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

/** The two that take turns, one inside the other. */
const TURNS: [string, string][] = [['《》', '〈〉'], ['“”', '‘’'], ['「」', '『』']];
const turnsOf = (open: string) => TURNS.find((two) => two.some((pair) => pair[0] === open));
/** An apostrophe is no quote. */
const APOSTROPHE = /(?<=\p{L})’(?=\p{L})/gu;

/** The first sign of the innermost pair of its kind that is still open at the end of `before`. */
function openIn(before: string, turns: [string, string]): string | null {
  const open: string[] = [];
  for (const sign of before.replace(APOSTROPHE, ' ')) {
    if (turns.some((pair) => pair[0] === sign)) open.push(sign);
    else if (turns.some((pair) => pair[1] === sign && pair[0] === open.at(-1))) open.pop();
  }
  return open.at(-1) ?? null;
}

/** Each of the signs as the other of the two. As long as before. */
export function takeTurns(words: string, open: string): string {
  const turns = turnsOf(open);
  if (!turns) return words;
  const [one, other] = turns;
  return words.replace(/[《》〈〉“”‘’「」『』]/gu, (sign, at: number) => {
    if (sign === '’' && /\p{L}/u.test(words[at - 1] ?? '') && /\p{L}/u.test(words[at + 1] ?? '')) return sign;
    return one.includes(sign) ? other[one.indexOf(sign)]! : other.includes(sign) ? one[other.indexOf(sign)]! : sign;
  });
}

/** Whether a pair in the words that is in no other of its kind begins with this. */
const holds = (words: string, open: string): boolean => {
  const turns = turnsOf(open);
  if (!turns) return false;
  let deep = 0;
  for (const sign of words.replace(APOSTROPHE, ' ')) {
    if (turns.some((pair) => pair[0] === sign)) { if (!deep && sign === open) return true; deep += 1; } else if (deep && turns.some((pair) => pair[1] === sign)) deep -= 1;
  }
  return false;
};

/**
 * What a pair typed over words does where they stand. A title in a title has 〈〉 in 《》,
 * a quote in a quote ‘’ in “”, and what is in the words already takes its turn too.
 * `off`: it stands there and goes away. `turn`: the signs in the words change places with the others of their kind.
 */
export function placed([open, close]: [string, string], before: string, words: string, after: string): { pair: [open: string, close: string]; off: boolean; turn: boolean } {
  const turns = turnsOf(open);
  if (!turns) return { pair: [open, close], off: before.endsWith(open) && after.startsWith(close), turn: false };
  // The other of the two is only there for this one when it took its turn.
  const there = turns.find((pair) => before.endsWith(pair[0]!) && after.startsWith(pair[1]!) && (pair[0] === open || openIn(before.slice(0, -1), turns) === open));
  const other = (sign: string) => turns.find((pair) => pair[0] !== sign)!;
  if (there) return { pair: [there[0]!, there[1]!], off: true, turn: holds(words, other(there[0]!)[0]!) };
  const around = openIn(before, turns);
  // A quote that is never closed may go on in the next paragraph, or be a slip.
  const inside = around === open && after.includes(turns.find((pair) => pair[0] === around)![1]!);
  const pair = inside ? other(open) : [open, close];
  return { pair: [pair[0]!, pair[1]!], off: false, turn: holds(words, pair[0]!) };
}
