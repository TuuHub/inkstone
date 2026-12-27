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
  | { op: 'add'; key: string; kind: 'text' | 'box'; text: string; x: number; y: number; w: number; h: number; fill?: string; ink?: string };

export interface Changes {
  /** How wide the widget was when they were made. What was moved is laid out as wide as this, and shown to scale. */
  width: number;
  list: Change[];
}

const MOST = 2000;
const BLOCK = /\n?(?:<!--|\/\*)inkstone:changes (\{[^\n]*\})(?:-->|\*\/)\s*$/u;

const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const word = (value: unknown): value is string => typeof value === 'string' && value.length <= 4000;
const sign = (value: unknown): value is Sign => {
  const at = value as Sign | null;
  return Boolean(at) && ['tag', 'cls', 'geo', 'text', 'data', 'path'].every((key) => word(at![key as keyof Sign])) && /^[a-z][\w-]*$/iu.test(at!.tag);
};
const sizes = (one: Record<string, unknown>, keys: string[]) => keys.every((key) => one[key] === undefined || number(one[key]));
function whole(value: unknown): value is Change {
  const one = value as Record<string, unknown> | null;
  if (!one || typeof one !== 'object') return false;
  if (one.op === 'add') return word(one.key) && word(one.text) && (one.kind === 'text' || one.kind === 'box') && ['x', 'y', 'w', 'h'].every((key) => number(one[key])) && [one.fill, one.ink].every((color) => color === undefined || word(color));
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

export const withoutChanges = (code: string): string => code.replace(BLOCK, '');

export function changesIn(code: string): Changes | null {
  const [, said] = code.match(BLOCK) ?? [];
  if (!said) return null;
  try {
    const changes = asChanges(JSON.parse(said));
    return changes?.list.length ? changes : null;
  } catch {
    return null;
  }
}

/** The code with these changes at its end, or with none. `component`: whether it is JSX, which has other comments than HTML. */
export function withChanges(code: string, changes: Changes | null, component: boolean): string {
  const bare = withoutChanges(code).trimEnd();
  if (!changes?.list.length) return bare;
  // Nothing in there may end the comment, or be taken for a tag.
  const said = JSON.stringify(changes).replace(/[<>/*]/gu, (letter) => `\\u00${letter.charCodeAt(0).toString(16).padStart(2, '0')}`);
  return `${bare}\n${component ? '/*' : '<!--'}inkstone:changes ${said}${component ? '*/' : '-->'}`;
}

/** Which thing a change is about, and what about it. Two with the same are one. */
const about = (one: Change): string => (one.op === 'add' ? `add ${one.key}` : `${one.op} ${one.at.path} ${one.at.text} ${one.op === 'text' ? one.index : one.op === 'color' ? one.prop : ''}`);

/** Both sets of changes. Where both changed the same, `mine` wins. */
export function mergeChanges(theirs: Changes | null, mine: Changes | null): Changes | null {
  if (!theirs || !mine) return mine ?? theirs;
  const own = new Set(mine.list.map(about));
  return { width: mine.width, list: [...theirs.list.filter((one) => !own.has(about(one))), ...mine.list] };
}
