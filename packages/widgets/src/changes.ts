// What a person changed on the screen of a widget. What was written stays as it
// is, and the changes stand in a comment at its end: whoever reads the code reads
// them too, and whoever writes it anew can take them over. The page lays them over
// what the code draws.

/** How a thing is known again, in a page drawn anew from code that may have changed. */
export interface Sign { tag: string; id?: string; cls: string; geo: string; text: string; data: string; path: string }

export type Change =
  | { op: 'text'; at: Sign; index: number; from: string; to: string }
  | { op: 'box'; at: Sign; dx: number; dy: number; w?: number; h?: number; sx?: number; sy?: number }
  | { op: 'color'; at: Sign; prop: 'fill' | 'stroke' | 'color' | 'background'; value: string }
  | { op: 'delete'; at: Sign }
  /** An arrow goes from `x`, `y` by `w`, `h`, which may be less than nothing. */
  | { op: 'add'; key: string; kind: 'text' | 'box' | 'arrow'; text: string; x: number; y: number; w: number; h: number; fill?: string; ink?: string };

export interface Changes {
  /** How wide the widget was when they were made. What was moved is laid out as wide as this, and shown to scale. */
  width: number;
  list: Change[];
}

const MOST = 2000;
/** The most letters that one thing in them may have. */
export const LONGEST = 4000;
/** How the comment begins and ends: in HTML, and in JSX. */
const HTML = { open: '<!--inkstone:changes ', ends: /\}--!?>$/u };
const JSX = { open: '/*inkstone:changes ', ends: /\}\*\/$/u };

const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const word = (value: unknown): value is string => typeof value === 'string' && value.length <= LONGEST;
const sign = (value: unknown): value is Sign => {
  const at = value as Sign | null;
  return Boolean(at) && ['tag', 'cls', 'geo', 'text', 'data', 'path'].every((key) => word(at![key as keyof Sign])) && /^[a-z][\w-]*$/iu.test(at!.tag);
};
const sizes = (one: Record<string, unknown>, keys: string[]) => keys.every((key) => one[key] === undefined || number(one[key]));
function whole(value: unknown): value is Change {
  const one = value as Record<string, unknown> | null;
  if (!one || typeof one !== 'object') return false;
  if (one.op === 'add') return word(one.key) && word(one.text) && ['text', 'box', 'arrow'].includes(one.kind as string) && ['x', 'y', 'w', 'h'].every((key) => number(one[key])) && [one.fill, one.ink].every((color) => color === undefined || word(color));
  if (!sign(one.at)) return false;
  if (one.op === 'delete') return true;
  if (one.op === 'text') return number(one.index) && word(one.from) && word(one.to);
  if (one.op === 'color') return ['fill', 'stroke', 'color', 'background'].includes(one.prop as string) && word(one.value);
  return one.op === 'box' && number(one.dx) && number(one.dy) && sizes(one, ['w', 'h', 'sx', 'sy']);
}

/** Only what has the shape of changes, whoever says it has them. */
export function asChanges(value: unknown): Changes | null {
  const all = value as Changes | null;
  if (!all || !number(all.width) || all.width < 1 || all.width > 8000 || !Array.isArray(all.list) || all.list.length > MOST) return null;
  return { width: Math.round(all.width), list: all.list.filter(whole) };
}

/** The comment, where the last line is one. Read without a pattern, which a long line could keep busy. */
function block(code: string): { from: number; said: string } | null {
  const whole = code.trimEnd();
  const from = whole.lastIndexOf('\n') + 1;
  const line = whole.slice(from);
  const marks = [HTML, JSX].find(({ open }) => line.startsWith(`${open}{`));
  // A browser ends a comment at `--!>` too.
  const end = marks?.ends.exec(line);
  return marks && end ? { from, said: line.slice(marks.open.length, end.index + 1) } : null;
}

export function withoutChanges(code: string): string {
  const found = block(code);
  return found ? code.slice(0, Math.max(0, found.from - 1)) : code;
}

export function changesIn(code: string): Changes | null {
  const found = block(code);
  if (!found) return null;
  try {
    const changes = asChanges(JSON.parse(found.said));
    return changes?.list.length ? changes : null;
  } catch {
    return null;
  }
}

/** The code with these changes at its end, or with none. */
export function withChanges(code: string, changes: Changes | null): string {
  const bare = withoutChanges(code).trimEnd();
  if (!changes?.list.length) return bare;
  // Nothing in there may end the comment, or be taken for a tag.
  const said = JSON.stringify(changes).replace(/[<>/*]/gu, (letter) => `\\u00${letter.charCodeAt(0).toString(16).padStart(2, '0')}`);
  // HTML begins with a tag, or with a comment that begins like one.
  return bare.trimStart().startsWith('<') ? `${bare}\n${HTML.open}${said}-->` : `${bare}\n${JSX.open}${said}*/`;
}

/** Which thing a change is about, and what about it. Two with the same are one. */
const about = (one: Change): string => (one.op === 'add' ? `add ${one.key}` : `${one.op} ${one.at.path} ${one.at.text} ${one.op === 'text' ? one.index : one.op === 'color' ? one.prop : ''}`);

/**
 * What one made of `base`, laid over what stands there by now. Only what they
 * changed or took away themselves counts: there theirs holds, and everything
 * else is as it stands.
 */
export function mergeChanges(base: Changes | null, theirs: Changes | null, mine: Changes | null): Changes | null {
  const by = (changes: Changes | null) => new Map((changes?.list ?? []).map((one) => [about(one), JSON.stringify(one)]));
  const [was, now] = [by(base), by(mine)];
  const own = new Set([...was.keys(), ...now.keys()].filter((key) => was.get(key) !== now.get(key)));
  if (!own.size) return theirs;
  const width = (mine ?? theirs)?.width ?? 0;
  // What they put in at another width keeps its place on the screen. What was moved is left as it is said: the page under it is laid out anew.
  const fitted = (one: Change): Change => {
    if (one.op !== 'add' || theirs!.width === width) return one;
    const by = (side: number) => Math.round((side * width * 10) / theirs!.width) / 10;
    return { ...one, x: by(one.x), y: by(one.y), w: by(one.w), h: by(one.h) };
  };
  const list = [...(theirs?.list ?? []).filter((one) => !own.has(about(one))).map(fitted), ...(mine?.list ?? []).filter((one) => own.has(about(one)))];
  return list.length ? { width, list } : null;
}
