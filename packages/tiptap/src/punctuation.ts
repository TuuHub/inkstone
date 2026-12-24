// The marks a book has, for the ones a keyboard has: curly quotes, a dash and
// an ellipsis. Between Han characters they are the Chinese ones.

import { Extension, InputRule } from '@tiptap/core';

const HAN = /[\u3001-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/u;
/** What a quote opens after, besides nothing at all. */
const OPENS = /[\s([{<\u2018\u201c\u2014\u2013\u3008-\u3011\uff08\uff3b\uff5b/|\ufffc-]/u;
/** Which of the two a quote is, after what stands before it. */
function side(before: string, [open, close]: [string, string]): string {
  const last = before.at(-1);
  if (last === undefined || OPENS.test(last)) return open;
  // Chinese has no blanks to go by. One that was opened there is closed now.
  if (HAN.test(last)) return before.lastIndexOf(open) > before.lastIndexOf(close) ? close : open;
  return close;
}

/**
 * What was just typed, as it is printed: how much of the end of the line goes, and what comes there.
 * `line`: all that stands in it, up to and with that key.
 * `skip`: whether the quote after this stays as it was typed.
 */
export function smarten(line: string, skip: (before: string) => boolean = () => false): { goes: string; comes: string } | null {
  const typed = line.at(-1);
  const before = line.slice(0, -1);
  // Between backticks it will be code.
  if (before.split('`').length % 2 === 0) return null;
  if (typed === '"' || typed === "'") return skip(before) ? null : { goes: typed, comes: side(before, typed === '"' ? ['\u201c', '\u201d'] : ['\u2018', '\u2019']) };
  // Three at the start of a line are a rule across the page, and two are half of one.
  const dash = /([^\s|!<-])--$/u.exec(line);
  if (dash) return { goes: '--', comes: HAN.test(dash[1]!) ? '\u2014\u2014' : '\u2014' };
  // After a blank only with another one behind it: `run --help` is no dash.
  const alone = /([^\s|!<-])\s(---?\s)$/u.exec(line);
  if (alone) return { goes: alone[2]!, comes: `${HAN.test(alone[1]!) ? '\u2014\u2014' : '\u2014'}${typed}` };
  // Many write three.
  if (/\S\u2014-$/u.test(line)) return { goes: '\u2014-', comes: '\u2014' };
  const dots = /(^|[^.])\.\.\.$/u.exec(line);
  if (dots) return { goes: '...', comes: HAN.test(dots[1]!) ? '\u2026\u2026' : '\u2026' };
  return /(?:^|[^。])。。。$/u.test(line) ? { goes: '。。。', comes: '\u2026\u2026' } : null;
}

export interface SmartPunctuationOptions {
  /** Asked at each key. */
  enabled: () => boolean;
  /** Whether a quote after this stays as it was typed, as in what a shortcode is given. Code is never asked about. */
  skip: (before: string) => boolean;
}

export const SmartPunctuation = Extension.create<SmartPunctuationOptions>({
  name: 'smartPunctuation',

  addOptions: () => ({ enabled: () => true, skip: () => false }),

  addInputRules() {
    const { enabled, skip } = this.options;
    return [new InputRule({
      find: (text) => {
        const made = enabled() ? smarten(text, skip) : null;
        return made && { index: text.length - made.goes.length, text: made.goes, data: { comes: made.comes } };
      },
      handler: ({ state, range, match }) => { state.tr.insertText((match.data as { comes: string }).comes, range.from, range.to); },
    })];
  },
});
