import { HttpError } from './errors.js';

export async function callApi(service, url, options) {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new HttpError(502, `Không kết nối được ${service}`);
  }
  if (!res.ok) throw new HttpError(502, `${service} trả về lỗi ${res.status}`);
  return res;
}
