// Tìm link output trong log của GitHub Actions. Trả về [{ name, url }], không trùng.
export function findOutputLinks(log, pattern) {
  const plain = log.replace(/\x1b\[[0-9;]*m/g, '');
  const urls = plain.match(new RegExp(pattern, 'g')) ?? [];
  // Log in cả nội dung lệnh (link còn $BIEN) và che secret bằng ***. Các link đó không dùng được.
  const usable = urls.map((u) => u.replace(/[.,;)\]]+$/, '')).filter((u) => !/[$]|\*\*\*/.test(u));
  return [...new Set(usable)].map((url) => ({ name: fileName(url), url }));
}

const fileName = (url) => {
  const path = url.replace(/[?#].*$/, '');
  return path.slice(path.lastIndexOf('/') + 1) || path;
};
