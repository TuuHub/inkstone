// Brackets in the field of a formula. They come in twos, so what is half
// written can be drawn already.

/** `[` is not among them: `[0, 1)` is right as it is. */
const PAIRS = { tex: { '{': '}' }, typst: { '(': ')', '{': '}', '"': '"' } } as const;
export type Written = keyof typeof PAIRS;
const pairsOf = (written: Written): Record<string, string> => PAIRS[written];

/** Whether the sign that ends here is only a sign, after a backslash. */
const isSaid = (text: string) => /(?:^|[^\\])(?:\\\\)*\\$/u.test(text);

/** Where the bracket ends that the caret is in, or null. */
export function endOf(text: string, at: number, written: Written): number | null {
  const pairs = pairsOf(written);
  const open: string[] = [];
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (index === at) depth = open.length;
    const sign = text[index]!;
    if (sign === '\\') { index += 1; if (index === at) depth = open.length; continue; }
    if (open.at(-1) === '"') { if (sign !== '"') continue; } else if (pairs[sign]) { open.push(sign); continue; }
    if (open.length && sign === pairs[open.at(-1)!]) {
      open.pop();
      if (index >= at && open.length < depth) return index + 1;
    }
  }
  return null;
}

export interface Edit {
  /** What goes, and what comes in its place. */
  from: number;
  to: number;
  put: string;
  /** What is chosen after it. */
  start: number;
  end: number;
}

/** What a key does here besides what it always does. */
export function pressed(key: string, text: string, from: number, to: number, written: Written): Edit | null {
  const pairs = pairsOf(written);
  const [before, after] = [text.slice(0, from), text.slice(to)];
  const over = { from, to: from, put: '', start: from + 1, end: from + 1 };
  if (isSaid(before) && key !== 'Backspace') return null;
  if (key === 'Backspace') {
    const opened = before.at(-1);
    return from === to && opened && pairs[opened] === after[0] && !isSaid(before.slice(0, -1)) ? { from: from - 1, to: to + 1, put: '', start: from - 1, end: from - 1 } : null;
  }
  // Over the one that is there already.
  if (from === to && Object.values(pairs).includes(key) && after[0] === key && endOf(text, from, written) === from + 1) return over;
  const close = pairs[key];
  if (!close) return null;
  if (from !== to) return { from, to, put: `${key}${text.slice(from, to)}${close}`, start: from + 1, end: to + 1 };
  // Before a word it goes around that word, or somebody is about to say where it ends.
  if (/^[\p{L}\p{N}\\]/u.test(after) || (key === '"' && /[\p{L}\p{N}]$/u.test(before))) return null;
  return { from, to, put: key + close, start: from + 1, end: from + 1 };
}

/** What was copied with the signs around it that make it a formula elsewhere. */
export function bare(copied: string): string | null {
  const text = copied.trim();
  const [, one, two, three, four] = /^(?:\$\$([^$]+)\$\$|\$([^$]+)\$|\\\[([\s\S]+)\\\]|\\\(([\s\S]+)\\\))$/u.exec(text) ?? [];
  return (one ?? two ?? three ?? four)?.trim() || null;
}
