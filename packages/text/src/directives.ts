// Reading `[!…]` marks: which paragraphs are one, and what is wrong with one
// that will not work, in words a writer can act on.

import type { Note } from './notes.ts';
import type { SongSource } from './songs.ts';

const FULL_WIDTH_RE = /^\s*[[【［]\s*[!！]\s*([a-z]*)/iu;
const NAME_RE = /^\s*\[!\s*([a-z][a-z0-9-]*)?/iu;
const WHOLE_RE = /^\s*\[!([a-z][a-z0-9-]*)(?:\s((?:[^"'\]]|"[^"]*"|'[^']*')*))?\]\s*$/iu;
const HEAD_RE = /^\s*\[!([a-z][a-z0-9-]*)(?:\s((?:[^"'\]]|"[^"]*"|'[^']*')*))?\]/iu;
const ATTRIBUTE_RE = /(?<![a-z0-9-])([a-z][a-z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+))/iuy;

export interface AttributeRule {
  required?: boolean;
  pattern?: string;
  enum?: string[];
  minLength?: number;
  min?: number;
  max?: number;
}

export interface Rule {
  /** `inline` marks open a line that goes on; the others stand alone. */
  kind: 'block' | 'inline';
  attributes?: Record<string, AttributeRule>;
  exactlyOneOf?: string[][];
  /**
   * An address this mark stands for, as a pattern whose named groups are its
   * attributes: `^https://example\\.com/embed\\?id=(?<id>\\d+)`. A frame of it in an
   * old post becomes the mark, and so does the address pasted on its own.
   */
  from?: string;
  /** The same with blanks: `https://example.com/embed?id={id}`. */
  stands?: string[];
  /** Its attributes are read also where it opens a line. */
  reads?: boolean;
}
/** The marks there are, by name. */
export type Rules = Record<string, Rule>;

export interface DirectiveRead {
  name: string;
  attributes: Given;
}

export type DirectiveCheck =
  | { status: 'none' }
  | { status: 'ok'; directive: DirectiveRead }
  | { status: 'bad'; note: Note };

// --- Written ------------------------------------------------------------------------

export type Given = Record<string, string>;

/** One value, so that it reads back as it is. */
const quoted = (value: string) => (/^[^\s"'\]=“”]+$/u.test(value) ? value : value.includes('"') ? (value.includes("'") ? `"${value.replaceAll('"', '”')}"` : `'${value}'`) : `"${value}"`);
export const writeMark = (name: string, given: Given): string => `[!${[name, ...Object.entries(given).filter(([, value]) => value !== '').map(([key, value]) => `${key}=${quoted(value)}`)].join(' ')}]`;

const PAIR = /([a-z][a-z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+))/giu;
/** The `key=value` pairs in some text, right or not. */
export const pairsIn = (text: string): Given => Object.fromEntries([...text.matchAll(PAIR)].map(([, key, double, single, bare]) => [key!.toLowerCase(), double ?? single ?? bare ?? '']));

/** Half way through a `[!mark key="…"]`, whose quotes have to stay as they are. */
export const inMark = (before: string): boolean => /\[!?[^\]\n]*=$|\[![^\]\n]*$/u.test(before);

// --- Read ---------------------------------------------------------------------------

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = row[j]!;
      row[j] = Math.min(above + 1, row[j - 1]! + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return row[b.length]!;
}

function nearest(name: string, names: string[]): string | null {
  let best: { name: string; score: number } | null = null;
  for (const candidate of names) {
    const score = distance(name.toLowerCase(), candidate);
    if (score <= 2 && score < candidate.length && (!best || score < best.score)) best = { name: candidate, score };
  }
  return best?.name ?? null;
}

function readAttributes(raw: string): { attributes: Given } | { note: Note } {
  const attributes: Given = {};
  let cursor = 0;
  for (;;) {
    cursor += raw.slice(cursor).match(/^\s*/u)![0].length;
    if (cursor >= raw.length) return { attributes };
    ATTRIBUTE_RE.lastIndex = cursor;
    const match = ATTRIBUTE_RE.exec(raw);
    const empty = match ? null : raw.slice(cursor).match(/^([a-z][a-z0-9-]*)\s*=\s*(?:$|(?=[a-z][a-z0-9-]*\s*=))/iu)?.[1];
    if (empty) return { note: { say: '{key} has no value', with: { key: empty } } };
    if (!match) return { note: { say: 'Cannot read “{text}”, write name=value', with: { text: raw.slice(cursor).split(/\s/u)[0]! } } };
    const name = match[1]!.toLowerCase();
    if (Object.hasOwn(attributes, name)) return { note: { say: '{key} is repeated', with: { key: name } } };
    // Curly quotes around a value; inside straight ones they are part of the text.
    if (/^[“”]/u.test(match[4] ?? '')) return { note: { say: 'Use straight quotes: "' } };
    attributes[name] = match[2] ?? match[3] ?? match[4] ?? '';
    cursor = ATTRIBUTE_RE.lastIndex;
  }
}

/** Whether a paragraph's text is a `[!mark …]` and nothing else, right or not. */
export const isMark = (text: string): boolean => WHOLE_RE.test(text);

/** Checks one paragraph's text. `none` means it is prose, not a directive. */
export function checkDirective(text: string, rules: Rules): DirectiveCheck {
  const names = Object.keys(rules);

  const opening = text.match(NAME_RE);
  if (!opening) {
    const wide = text.match(FULL_WIDTH_RE);
    // `【！` alone is a person writing; with a known name after it, a slip.
    if (wide?.[1] && nearest(wide[1], names)) {
      return { status: 'bad', note: { say: 'Use half-width marks: [!{name} …]', with: { name: nearest(wide[1], names)! } } };
    }
    return { status: 'none' };
  }

  const name = (opening[1] ?? '').toLowerCase();
  if (!name) return { status: 'none' };
  const rule = rules[name];
  if (!rule) {
    const guess = nearest(name, names);
    return {
      status: 'bad',
      note: guess ? { say: 'No {name}. Did you mean {guess}?', with: { name, guess } } : { say: 'No mark called {name}', with: { name } },
    };
  }
  // A poem's marker opens a line of its own title; the rest is verse.
  if (rule.kind === 'inline' && !rule.reads) return { status: 'ok', directive: { name, attributes: {} } };

  const whole = text.match(rule.kind === 'inline' ? HEAD_RE : WHOLE_RE);
  if (!whole) {
    if (/=\s*[“”]/u.test(text)) return { status: 'bad', note: { say: 'Use straight quotes: "' } };
    if (((text.match(/"/gu)?.length ?? 0) % 2) === 1) return { status: 'bad', note: { say: 'A quote is missing' } };
    if (!text.includes(']')) return { status: 'bad', note: { say: 'The closing ] is missing' } };
    return { status: 'bad', note: { say: 'A mark needs a paragraph of its own' } };
  }

  const read = readAttributes(whole[2] ?? '');
  if ('note' in read) return { status: 'bad', note: read.note };
  const { attributes } = read;

  const allowed = rule.attributes ?? {};
  for (const key of Object.keys(attributes)) {
    if (Object.hasOwn(allowed, key)) continue;
    const guess = nearest(key, Object.keys(allowed));
    return { status: 'bad', note: guess ? { say: 'No {name}. Did you mean {guess}?', with: { name: key, guess } } : { say: '{name} does not know {key}', with: { name, key } } };
  }
  for (const [key, spec] of Object.entries(allowed)) {
    const value = attributes[key];
    if (value === undefined) {
      if (spec.required) return { status: 'bad', note: { say: '{name} needs {key}', with: { name, key } } };
      continue;
    }
    if (spec.minLength && value.trim().length < spec.minLength) return { status: 'bad', note: { say: '{key} is empty', with: { key } } };
    if (spec.pattern && !new RegExp(spec.pattern, 'u').test(value)) {
      return { status: 'bad', note: { say: '{key} cannot be “{value}”', with: { key, value } } };
    }
    if (spec.enum && !spec.enum.includes(value)) {
      return { status: 'bad', note: { say: '{key} can only be {values}', with: { key, values: spec.enum.join(', ') } } };
    }
    if (spec.min !== undefined && value !== '' && Number(value) < spec.min) return { status: 'bad', note: { say: '{key} is too small', with: { key } } };
    if (spec.max !== undefined && Number(value) > spec.max) return { status: 'bad', note: { say: '{key} is too large', with: { key } } };
  }
  for (const group of rule.exactlyOneOf ?? []) {
    const given = group.filter((key) => attributes[key] !== undefined);
    if (given.length === 0) return { status: 'bad', note: { say: '{name} needs {key}', with: { name, key: group.join(' / ') } } };
    if (given.length > 1) return { status: 'bad', note: { say: 'Keep only one of {keys}', with: { keys: given.join(', ') } } };
  }
  return { status: 'ok', directive: { name, attributes } };
}

export interface FootnoteScan {
  references: string[];
  definition: string | null;
}

/** `[^1]` marks in one paragraph, and the label it defines when it is a note. */
export function scanFootnotes(text: string): FootnoteScan {
  const definition = text.match(/^\s*\[\^([^\]\r\n]+)\]:/u)?.[1]?.trim() ?? null;
  const body = definition ? text.replace(/^\s*\[\^[^\]\r\n]+\]:/u, '') : text;
  return {
    definition,
    references: [...body.matchAll(/\[\^([^\]\r\n]+)\]/gu)].map((match) => match[1]!.trim()),
  };
}

// --- Addresses ----------------------------------------------------------------------

const bare = (host: string) => host.replace(/^www\./u, '');

/** What an address says about the fields, when it is of the kind the pattern describes. */
export function fromAddress(address: string, pattern: string): Given | null {
  // Braces are not letters an address may have.
  const marks: string[] = [];
  const shape = URL.parse(pattern.replace(/\{([a-z][a-z0-9-]*)\}/giu, (_, key: string) => `zz${marks.push(key.toLowerCase()) - 1}zz`));
  const url = URL.parse(address.trim());
  if (!shape || !url || !/^https?:$/u.test(url.protocol) || bare(shape.host) !== bare(url.host)) return null;
  const given: Given = {};
  const take = (wanted: string, there: string): boolean => {
    const keys: string[] = [];
    const source = wanted.split(/zz(\d+)zz/u).map((part, index) => {
      if (index % 2) { keys.push(marks[Number(part)]!); return '([^/]+?)'; }
      return part.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&');
    }).join('');
    const match = there.match(new RegExp(`^${source}$`, 'iu'));
    if (!match) return false;
    keys.forEach((key, index) => { given[key] = match[index + 1]!; });
    return true;
  };
  let path: string;
  try { path = decodeURIComponent(url.pathname); } catch { path = url.pathname; }
  if (!take(shape.pathname.replace(/\/$/u, ''), path.replace(/\/$/u, ''))) return null;
  for (const [key, wanted] of shape.searchParams) {
    const there = url.searchParams.get(key);
    // What may be left out may be left out there too.
    if (there === null && /^zz\d+zz$/u.test(wanted) && shape.searchParams.size > 1) continue;
    if (there === null || !take(wanted, there)) return null;
  }
  return marks.length === 0 || Object.keys(given).length ? given : null;
}

/** The mark an address stands for, written out. */
export function markOf(address: string, rules: Rules): string | null {
  for (const [name, { from, stands = [] }] of Object.entries(rules)) {
    for (const pattern of stands) {
      const given = fromAddress(address, pattern);
      if (given) return writeMark(name, given);
    }
    const match = from ? address.trim().match(new RegExp(from, 'iu')) : null;
    if (!match) continue;
    return writeMark(name, Object.fromEntries(Object.entries(match.groups ?? {}).filter(([, value]) => value)));
  }
  return null;
}

// --- Songs --------------------------------------------------------------------------

const number: AttributeRule = { pattern: '^[1-9]\\d*$' };

/** The one mark there always is: `[!music id=…]`, or the attribute of a source of your own. */
export function songRule(sources: SongSource[] = []): Rules {
  const keys = ['id', ...sources.map((source) => source.key)];
  return { music: { kind: 'block', attributes: Object.fromEntries(keys.map((key) => [key, number])), exactlyOneOf: [keys] } };
}
