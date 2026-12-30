// The keys for what is done here, by the name of it, and which others somebody
// may take instead. `⌘` is Control where there is no ⌘. `G A` is one key and
// then the other.

export const USUAL = {
  commands: '⌘K', search: '/', guide: '?', help: '⌘/', source: "⌘'", create: 'C', side: '⌘\\',
  all: 'G A', spaces: 'G H', waiting: 'G W', drafts: 'G D', published: 'G P', tags: 'G T', settings: 'G S',
  choose: 'X', name: 'R', under: '⇧C', preview: '⌘⇧E', publish: '⌘⇧P', unpublish: '⇧U', properties: '⌘.', history: 'H', copy: 'L', page: 'V',
  status: 'S', defer: 'D', pin: 'P', unlisted: 'U', move: 'M', export: '⇧E', archive: 'A', remove: '⌘⌫', find: '⌘F',
  bold: '⌘B', italic: '⌘I', underline: '⌘U', highlight: '⌘⇧H', strike: '⌘⇧X', inline: '⌘E', link: '⌘K', comment: '⌘⌥M',
  heading1: '⌘⌥2', heading2: '⌘⌥3', heading3: '⌘⌥4', bullets: '⌘⇧8', numbers: '⌘⇧9', quote: '⌘⇧B', block: '⌘⇧\\', raise: '⌥↑', lower: '⌥↓', alternative: '⌘⇧↵',
} as const;
export type KeyName = keyof typeof USUAL;
/** Those chosen instead. Null is the usual one again. */
export type OwnKeys = Partial<Record<KeyName, string | null>>;

export const KEY_NAMES = Object.keys(USUAL) as KeyName[];
/** What is done to a text while it is written, which needs its letters for itself. */
const IN_TEXT = ['bold', 'italic', 'underline', 'highlight', 'strike', 'inline', 'link', 'comment', 'heading1', 'heading2', 'heading3', 'bullets', 'numbers', 'quote', 'block', 'raise', 'lower', 'alternative'] as const satisfies KeyName[];
export type TextKeyName = (typeof IN_TEXT)[number];
export const isOfText = (name: KeyName): name is TextKeyName => (IN_TEXT as readonly KeyName[]).includes(name);
/** Those that can be two keys, one after the other. */
export const isInTwo = (name: KeyName): boolean => USUAL[name].includes(' ');

/** What a text, a list or the browser needs, and nobody can take. */
const KEPT = new Set([
  ...'ACHMNQRSTVWXYZ'.split('').map((letter) => `⌘${letter}`), ...'NQRSTVWZ'.split('').map((letter) => `⌘⇧${letter}`),
  'J', 'K', '↵', '⇧↵', '⌘↵', '⌫', '⇧⌫', '⌥⌫', '↑', '↓', '⇧↑', '⇧↓', '⌘↑', '⌘↓', '⌘⇧↑', '⌘⇧↓',
]);
const STEP = /^⌘?⇧?⌥?[A-Z\d,./\\;'[\]\-=`↑↓↵⌫]$/u;

/** Why something cannot be done with these: they are none, they are needed elsewhere, or a letter alone would be written. */
export function keyTrouble(name: KeyName, keys: string): 'none' | 'kept' | 'bare' | null {
  if (keys !== '?' && !STEP.test(keys) && !(isInTwo(name) && /^[A-Z] [A-Z]$/u.test(keys))) return 'none';
  if (KEPT.has(keys)) return 'kept';
  return isOfText(name) && !/[⌘⌥]/u.test(keys) ? 'bare' : null;
}

/** Those that came when people had long chosen keys of their own, which may be these. */
const LATER: readonly KeyName[] = ['choose'];
const isSame = (one: string, other: string) => one === other || one.startsWith(`${other} `) || other.startsWith(`${one} `);
/** None, where one that came later would take what was given to something else. */
export function keysFor(name: KeyName, own: OwnKeys): string {
  const usual = USUAL[name];
  return own[name] ?? (LATER.includes(name) && Object.values(own).some((keys) => keys && isSame(keys, usual)) ? '' : usual);
}

/** ⌘K is a link where words are chosen, and the search anywhere else. */
const SHARED: readonly KeyName[] = ['link', 'commands'];
/** Whoever has these keys already, or begins with one of them. */
export const holders = (name: KeyName, keys: string, own: OwnKeys): KeyName[] => KEY_NAMES.filter((other) => {
  if (other === name || (SHARED.includes(name) && SHARED.includes(other))) return false;
  const theirs = keysFor(other, own);
  return theirs !== '' && keys !== '' && isSame(theirs, keys);
});

/** What is wrong with a choice of them, or nothing. */
export function ownKeysTrouble(own: unknown): string | null {
  if (typeof own !== 'object' || own === null || Array.isArray(own)) return 'an object of keys by name';
  for (const [name, keys] of Object.entries(own)) {
    if (!Object.hasOwn(USUAL, name)) return `by one of these names: ${KEY_NAMES.join(', ')}`;
    if (keys === null) continue;
    const trouble = typeof keys === 'string' ? keyTrouble(name as KeyName, keys) : 'none';
    if (trouble === 'none') return `keys like ⌘⇧B, in the order ⌘⇧⌥, and not ${JSON.stringify(keys)}`;
    if (trouble === 'kept') return `not ${keys}, which is needed as it is`;
    if (trouble === 'bare') return `held with ⌘ or ⌥ for ${name}, because letters are written in a text`;
  }
  return null;
}
/** Two that would be the same. */
export function keysClash(own: OwnKeys): [KeyName, KeyName] | null {
  for (const name of KEY_NAMES) {
    const [other] = holders(name, keysFor(name, own), own);
    if (other) return [name, other];
  }
  return null;
}
