// The marks a book has, for the ones a keyboard has: curly quotes, a dash and
// an ellipsis. Between Han characters they are the Chinese ones.

const HAN = /[\u3001-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/u;
/** What a quote opens after, besides nothing at all. */
const OPENS = /[\s([{<\u2018\u201c\u2014\u2013\u3008-\u3011\uff08\uff3b\uff5b/|\ufffc-]/u;
/** Half way through a `[!mark key="…"]`, whose quotes have to stay as they are. */
const IN_MARK = /\[!?[^\]\n]*=$|\[![^\]\n]*$/u;

/** Which of the two a quote is, after what stands before it. */
function side(before: string, [open, close]: [string, string]): string {
  const last = before.at(-1);
  if (last === undefined || OPENS.test(last)) return open;
  // Chinese has no blanks to go by. One that was opened there is closed now.
  if (HAN.test(last)) return before.lastIndexOf(open) > before.lastIndexOf(close) ? close : open;
  return close;
}

/** `line`: all that stands in it, up to and with what was just typed. How much of its end goes, and what comes there. */
export function smart(line: string): { goes: string; comes: string } | null {
  const typed = line.at(-1);
  const before = line.slice(0, -1);
  if (typed === '"' || typed === "'") return IN_MARK.test(before) ? null : { goes: typed, comes: side(before, typed === '"' ? ['\u201c', '\u201d'] : ['\u2018', '\u2019']) };
  // Three at the start of a line are a rule across the page, and two are half of one.
  const dash = /([^\s|!<-])(\s?)--$/u.exec(line);
  if (dash) return { goes: '--', comes: HAN.test(dash[1]!) ? '\u2014\u2014' : '\u2014' };
  const dots = /(^|[^.])\.\.\.$/u.exec(line);
  if (dots) return { goes: '...', comes: HAN.test(dots[1]!) ? '\u2026\u2026' : '\u2026' };
  return /(?:^|[^。])。。。$/u.test(line) ? { goes: '。。。', comes: '\u2026\u2026' } : null;
}
