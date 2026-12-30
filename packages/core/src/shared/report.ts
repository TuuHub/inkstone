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

/**
 * Without the address of the site it was written on, which only that site knows. Whatever else tells who or where
 * somebody is, is taken out where REPORTS leads, and an email address is left whole for that.
 */
export const unnamed = (text: string, host: string): string => (host === 'localhost' ? text : text.replaceAll(host, (it, at: number) => (/[\w.+-]+@[\w.-]*$/u.test(text.slice(Math.max(0, at - 64), at)) ? it : '[site]')));

export const MOST = { what: 4000, where: 600, log: 24_000 } as const;

/** What came in from anywhere, for everybody to read. Too long is cut: of a log the latest counts. */
export function reportFrom(said: unknown): Report | null {
  const { what, where, log } = (typeof said === 'object' && said !== null ? said : {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' ? value.replaceAll('\r\n', '\n').replace(/[^\P{Cc}\n\t]/gu, '').trim() : '');
  const read = { what: text(what).slice(0, MOST.what), where: text(where).replace(/[^\S\n]+/gu, ' ').replace(/\n\s*/gu, '\n').slice(0, MOST.where), log: text(log).slice(-MOST.log) };
  return read.what ? read : null;
}
