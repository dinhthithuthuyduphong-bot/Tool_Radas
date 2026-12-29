// Đọc mô tả ticket để điền sẵn form. Ticket có thể theo mẫu "Nhãn: giá trị" hoặc viết tự do,
// nên kết quả chỉ là gợi ý: người dùng luôn xem lại trước khi chạy.
const IS = String.raw`\s*(?::|=|->|\|{1,2}|(?:là|is)(?=\s))\s*`;
const VALUE = String.raw`([\w][\w./-]*)`;

const findValue = (text, fullName, shortName) => {
  const match = text.match(new RegExp(`(?<![\\p{L}\\w])${fullName}${IS}${VALUE}`, 'iu'))
    ?? text.match(new RegExp(`^[\\s|#-]*${shortName}${IS}${VALUE}`, 'imu'));
  return match?.[1].replace(/[.\/-]+$/, '') ?? '';
};

export function parseDescription(description) {
  // Bỏ định dạng của Jira: *đậm*, {{code}}, {color:red}.
  const text = (description ?? '').replace(/\r/g, '').replace(/\{color(?::[^}]*)?\}|\{\{|\}\}|[*`]/g, '');
  return {
    baseBranch: findValue(text, 'base[ -]?branch', 'base'),
    releaseBranch: findValue(text, 'release[ -]?branch', 'release'),
    tag: findValue(text, '(?:sw[ -]?)?tag[ -]?name', '(?:sw[ -]?)?tag'),
    f195: findF195(text),
    ...findLinks(text),
  };
}

// Đoạn (cách nhau bởi dòng trống) có nhắc F195: tìm "<model> ... <các byte>".
function findF195(text) {
  const byte = '(?:0x)?[0-9a-f]{2}';
  const pattern = new RegExp(
    String.raw`(?<![\p{L}\w])([a-z][\w-]*)(?![\p{L}])(?:[\s:=|>\-{]|đổi|thành|sang|là|to)*?[\s:=|>{](${byte}(?:[\s,]+${byte})+)(?![\p{L}\w])`,
    'giu',
  );
  return text.split(/\n\s*\n/).filter((part) => /F195/i.test(part))
    .flatMap((part) => part.split('\n'))
    .filter((line) => !/https?:/.test(line))
    .flatMap((line) => [...line.replace(/F195/gi, ' ').matchAll(pattern)])
    .map(([, model, bytes]) => `${model} = ${bytes.split(/[\s,]+/).join(' ')}`)
    .join('; ');
}

// Mỗi link PR/commit thuộc về từ khóa gần nhất phía trước, trong cùng một đoạn.
function findLinks(text) {
  const links = { cherryPick: [], revert: [] };
  const tokens = /(cherry[ -]?pick)|(revert)|(https?:\/\/[^\s|\];,<>"]+)|(\n\s*\n)/gi;
  let current = null;
  let hasLink = false;
  for (const [, cherryPick, revert, link, gap] of text.matchAll(tokens)) {
    if (cherryPick || revert) {
      current = cherryPick ? 'cherryPick' : 'revert';
      hasLink = false;
    } else if (gap) {
      if (hasLink) current = null;
    } else if (current && /\/(pull|commit)\//.test(link)) {
      links[current].push(link.replace(/[.)]+$/, ''));
      hasLink = true;
    }
  }
  return { cherryPick: links.cherryPick.join('; '), revert: links.revert.join('; ') };
}
