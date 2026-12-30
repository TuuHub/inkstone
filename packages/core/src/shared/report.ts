// Something is wrong, in the words of whoever saw it. It becomes a public issue
// where the code lies, so it holds nothing but what they were shown before they sent it.

export interface Report {
  /** What happened, as they wrote it. */
  what: string;
  /** The version, and what they left in of the device and of how their server runs, a line each. */
  where: string;
  /** Empty unless they added it. */
  log: string;
}

/** Whose addresses say nothing about anybody. */
const PUBLIC = /^https?:\/\/(?:[\w-]+\.)*(?:github|tuuhub)\.com(?:[/?#]|$)/iu;
/** Without what tells who or where somebody is: it is told that something stood there, and of what kind. */
export const masked = (text: string): string => text
  .replace(/\b(?:https?|wss?|ftp):\/\/[^\s<>"'`）」』，。、]+/giu, (link) => (PUBLIC.test(link) ? link : '[link]'))
  .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu, '[email]')
  .replace(/(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?![\w.]\w)/gu, '[ip]')
  .replace(/(?<![\w:])[\da-f]{1,4}(?::[\da-f]{0,4}){3,7}(?![\w:])/giu, '[ip]')
  .replace(/(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)/gu, '[phone]')
  // A key or a token: long, and with letters and digits mixed.
  .replace(/\b(?=[\w-]*\d)(?=[\w-]*[a-z])[\w-]{24,}(?:\.[\w-]{16,})*/giu, '[key]');

export const MOST = { what: 4000, where: 600, log: 24_000 } as const;

/** What came in from anywhere, for everybody to read. Too long is cut: of a log the latest counts. */
export function reportFrom(said: unknown): Report | null {
  const { what, where, log } = (typeof said === 'object' && said !== null ? said : {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' ? masked(value.replaceAll('\r\n', '\n').replace(/[^\P{Cc}\n\t]/gu, '').trim()) : '');
  const read = { what: text(what).slice(0, MOST.what), where: text(where).replace(/[^\S\n]+/gu, ' ').replace(/\n\s*/gu, '\n').slice(0, MOST.where), log: text(log).slice(-MOST.log) };
  return read.what ? read : null;
}
