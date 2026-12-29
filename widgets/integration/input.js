import { HttpError } from '../../server/errors.js';
import { parseTicketKey } from '../../server/jira.js';

const LABELS = {
  target: 'Target',
  baseBranch: 'Base branch',
  releaseBranch: 'Release branch',
  tag: 'Tag name',
  f195: 'F195',
  cherryPick: 'Cherry-pick',
  revert: 'Revert',
};

// Đọc các dòng "Nhãn: giá trị" trong mô tả ticket để điền sẵn form.
export function parseDescription(description) {
  const lines = (description ?? '').replaceAll('*', '').split(/\r?\n/);
  const result = {};
  for (const [field, label] of Object.entries(LABELS)) {
    const line = lines.find((l) => l.trim().toLowerCase().startsWith(`${label.toLowerCase()}:`));
    let value = line?.slice(line.indexOf(':') + 1).trim() ?? '';
    if (field === 'cherryPick' || field === 'revert') {
      value = (value.match(/https?:\/\/[^\s|\];]+/g) ?? []).join('; ');
    }
    result[field] = value;
  }
  return result;
}

export function parseInput(body, config) {
  const input = {
    ticket: parseTicketKey(body.ticket),
    target: String(body.target ?? ''),
    baseBranch: parseRef(body.baseBranch, 'Base branch'),
    releaseBranch: parseRef(body.releaseBranch, 'Release branch'),
    tag: parseRef(body.tag, 'Tag name'),
    bswPath: String(body.bswPath ?? '').trim(),
    f195: parseF195(body.f195),
    cherryPick: parseLinks(body.cherryPick, config.repo.webUrl),
    revert: parseLinks(body.revert, config.repo.webUrl),
  };
  if (!Object.hasOwn(config.targets, input.target)) throw new HttpError(400, 'Chưa chọn target');
  if (input.releaseBranch === input.baseBranch) throw new HttpError(400, 'Release branch phải khác base branch');
  if (input.releaseBranch === input.tag) throw new HttpError(400, 'Tag name phải khác release branch');
  // Giá trị được đặt trong dấu "" của file shell, nên chặn ký tự làm hỏng hoặc chèn lệnh vào chuỗi.
  if (!input.bswPath || /["$`\r\n]|\\$/.test(input.bswPath)) {
    throw new HttpError(400, 'Path BSW trống hoặc có ký tự không cho phép: " $ ` hoặc \\ ở cuối');
  }
  return input;
}

function parseRef(value, label) {
  const ref = String(value ?? '').trim();
  const valid = /^[A-Za-z0-9_][\w.\/-]*$/.test(ref) && !/\.\.|\/\/|\/\.|[.\/]$|\.lock(\/|$)/.test(ref);
  if (!valid) throw new HttpError(400, `${label} trống hoặc không hợp lệ`);
  return ref;
}

// "s6hc = 66 77 88; s7ev = 11 22 33" -> [{ model, value: "{66,77,88}" }]
export function parseF195(text) {
  return split(text).map((part) => {
    const [, model, values] = part.match(/^([\w-]+)\s*[=:]\s*\{?([^{}]+)\}?$/) ?? [];
    const bytes = values?.split(/[\s,]+/).filter(Boolean) ?? [];
    if (!bytes.length || !bytes.every((b) => /^(0x)?[0-9a-f]{1,2}$/i.test(b))) {
      throw new HttpError(400, `F195 không hợp lệ: "${part}". Ví dụ đúng: s6hc = 66 77 88`);
    }
    return { model, value: `{${bytes.join(',')}}` };
  });
}

export function parseLinks(text, webUrl) {
  return split(text).map((link) => {
    const path = link.toLowerCase().startsWith(`${webUrl.toLowerCase()}/`)
      ? link.slice(webUrl.length).replace(/[?#].*$/, '').replace(/\/$/, '')
      : '';
    const sha = path.match(/^(?:\/commit|\/pull\/\d+\/(?:commits|changes))\/([0-9a-f]{7,40})$/i)?.[1];
    if (sha) return { link, sha };
    const pull = path.match(/^\/pull\/(\d+)(?:\/(?:files|commits|checks|changes))?$/)?.[1];
    if (pull) return { link, pull: Number(pull) };
    throw new HttpError(400, `Link phải là PR hoặc commit của ${webUrl}: "${link}"`);
  });
}

const split = (text) => String(text ?? '').split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
