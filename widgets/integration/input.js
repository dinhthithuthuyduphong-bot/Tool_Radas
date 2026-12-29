import { HttpError } from '../../server/errors.js';
import { parseTicketKey } from '../../server/jira.js';

export const FIELDS = [
  'ticket', 'baseBranch', 'releaseBranch', 'tag', 'bswPath', 'f195', 'cherryPick', 'revert',
];

export function parseInput(body, config) {
  const input = {
    ticket: parseTicketKey(body.ticket),
    baseBranch: parseRef(body.baseBranch, 'Base branch', 'baseBranch'),
    releaseBranch: parseRef(body.releaseBranch, 'Release branch', 'releaseBranch'),
    tag: parseRef(body.tag, 'Tag name', 'tag'),
    bswPath: String(body.bswPath ?? '').trim(),
    f195: parseF195(body.f195),
    cherryPick: parseLinks(body.cherryPick, config.repo.webUrl, 'cherryPick'),
    revert: parseLinks(body.revert, config.repo.webUrl, 'revert'),
  };
  if (input.releaseBranch === input.baseBranch) throw new HttpError(400, 'Release branch must differ from the base branch', 'releaseBranch');
  if (input.releaseBranch === input.tag) throw new HttpError(400, 'Tag name must differ from the release branch', 'tag');
  // The value goes inside "" in a shell file, so reject characters that would break or inject into the string.
  if (!input.bswPath || /["$`\r\n]|\\$/.test(input.bswPath)) {
    throw new HttpError(400, 'BSW path is empty or has a character that is not allowed: " $ ` or a trailing \\', 'bswPath');
  }
  return input;
}

function parseRef(value, label, field) {
  const ref = String(value ?? '').trim();
  const valid = /^[A-Za-z0-9_][\w.\/-]*$/.test(ref) && !/\.\.|\/\/|\/\.|[.\/]$|\.lock(\/|$)/.test(ref);
  if (!valid) throw new HttpError(400, `${label} is empty or invalid`, field);
  return ref;
}

// "s6hc = 66 77 88; s7ev = 11 22 33" -> [{ model, value: "{66,77,88}" }]
export function parseF195(text) {
  return split(text).map((part) => {
    const [, model, values] = part.match(/^([\w-]+)\s*[=:]\s*\{?([^{}]+)\}?$/) ?? [];
    const bytes = values?.split(/[\s,]+/).filter(Boolean) ?? [];
    if (!bytes.length || !bytes.every((b) => /^(0x)?[0-9a-f]{1,2}$/i.test(b))) {
      throw new HttpError(400, `Invalid F195: "${part}". Example: s6hc = 66 77 88`, 'f195');
    }
    return { model, value: `{${bytes.join(',')}}` };
  });
}

export function parseLinks(text, webUrl, field) {
  return split(text).map((link) => {
    const path = link.toLowerCase().startsWith(`${webUrl.toLowerCase()}/`)
      ? link.slice(webUrl.length).replace(/[?#].*$/, '').replace(/\/$/, '')
      : '';
    const sha = path.match(/^(?:\/commit|\/pull\/\d+\/(?:commits|changes))\/([0-9a-f]{7,40})$/i)?.[1];
    if (sha) return { link, sha };
    const pull = path.match(/^\/pull\/(\d+)(?:\/(?:files|commits|checks|changes))?$/)?.[1];
    if (pull) return { link, pull: Number(pull) };
    throw new HttpError(400, `Not a PR or commit link of ${webUrl}: "${link}"`, field);
  });
}

const split = (text) => String(text ?? '').split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
