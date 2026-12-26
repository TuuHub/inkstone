// Signs that come in twos. Without an editor, for the fields that are none.

const PAIRS = ['()', '[]', '{}', '""', "''", '“”', '‘’', '「」', '『』', '《》', '〈〉', '（）', '【】', '〔〕', '〖〗', '［］', '｛｝', '«»'];
const CURLY: Record<string, string> = { '""': '“”', "''": '‘’' };

/**
 * What goes before and after chosen words when this is typed over them, or null when it takes their place.
 * A Chinese keyboard sends “ and ” by turns with one key, and some send both at once, so either of the two is enough.
 */
export function pairOf(typed: string, curly = false): [open: string, close: string] | null {
  const pair = typed && PAIRS.find((two) => two === typed || (typed.length === 1 && two.includes(typed)));
  return pair ? [...(curly ? CURLY[pair] ?? pair : pair)] as [string, string] : null;
}

/** Whether there is something in it to put a pair around. A sign alone is meant to be replaced. */
export const isWords = (text: string): boolean => /[\p{L}\p{N}\p{Extended_Pictographic}\ufffc]/u.test(text);
