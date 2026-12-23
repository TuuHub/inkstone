// From the text to what a block is drawn with, and back.

import type { JSONContent } from '@tiptap/core';

import type { BlockField, BlockFields } from './define.ts';
import type { Value } from './template.ts';

export type Given = Record<string, string>;
export interface Line { [name: string]: string | string[] | boolean }

/** One value, so that it reads back as it is. */
const quoted = (value: string) => (/^[^\s"'\]=“”]+$/u.test(value) ? value : value.includes('"') ? (value.includes("'") ? `"${value.replaceAll('"', '”')}"` : `'${value}'`) : `"${value}"`);
export const writeMark = (name: string, given: Given): string => `[!${[name, ...Object.entries(given).filter(([, value]) => value !== '').map(([key, value]) => `${key}=${quoted(value)}`)].join(' ')}]`;

const PAIR = /([a-z][a-z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+))/giu;
/** The `key=value` pairs in some text, right or not. */
export const pairsIn = (text: string): Given => Object.fromEntries([...text.matchAll(PAIR)].map(([, key, double, single, bare]) => [key!.toLowerCase(), double ?? single ?? bare ?? '']));

/** Half way through a `[!mark key="…"]`, whose quotes have to stay as they are. */
export const inMark = (before: string): boolean => /\[!?[^\]\n]*=$|\[![^\]\n]*$/u.test(before);

/** Every field a template can ask for: what was given, or what stands there otherwise. */
export function valuesOf(fields: BlockField[], given: Given): Record<string, Value> {
  return Object.fromEntries(fields.map(({ key, type, start = '' }) => {
    const value = given[key] ?? start;
    return [key, type === 'list' ? value.split(/\s*[,，、]\s*/u).filter(Boolean) : type === 'switch' ? value === 'on' || value === 'yes' || value === 'true' : value];
  }));
}

/** What was filled in, each as what its field says it is: a number as a number. */
export function typedOf(fields: BlockField[], given: Given): Record<string, Value> {
  const filled = fields.filter(({ key }) => (given[key] ?? '') !== '');
  const values = valuesOf(filled, given);
  return Object.fromEntries(filled.map(({ key, type }) => [key, type === 'number' && Number.isFinite(Number(given[key])) ? Number(given[key]) : values[key]]));
}

// --- Lines --------------------------------------------------------------------------

const EMOJI = '(?:\\p{RI}\\p{RI}|[#*0-9]\\uFE0F?\\u20E3|\\p{Extended_Pictographic}(?:\\uFE0F|\\p{EMod})?(?:\\u200D\\p{Extended_Pictographic}(?:\\uFE0F|\\p{EMod})?)*)';
const REACTIONS = new RegExp(`^\\+\\s*((?:${EMOJI}(?:[×xX*]\\d{1,4})?\\s*)+)$`, 'u');
const REACTION = new RegExp(`(${EMOJI})(?:[×xX*](\\d{1,4}))?`, 'gu');

/** `marks` stand before each blank, and the last one after all of them. */
interface LineRule { names: string[]; marks: { text: string; test: RegExp }[] }
const rules = new Map<string, LineRule>();
function ruleOf(line: string): LineRule {
  const known = rules.get(line);
  if (known) return known;
  const parts = (line || '{text}').split(/\{([a-z][a-z0-9-]*)\}/iu);
  const marks = parts.filter((_, index) => index % 2 === 0).map((part) => {
    const text = part.trim();
    // A colon may be either one, and is not part of an address.
    const said = text.split(/\s+/u).map((word) => word.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&').replace(/[:：]/gu, '[:：](?!\\/\\/)')).join('\\s+');
    return { text, test: new RegExp(text ? `\\s*${said}\\s*` : part ? '\\s+' : '', 'gu') };
  });
  const rule = { names: parts.filter((_, index) => index % 2).map((name) => name.toLowerCase()), marks };
  rules.set(line, rule);
  return rule;
}

/**
 * What stands in a line's blanks, each as short as can be; null when the line is
 * not of this shape. From the third blank on it may do without the rest.
 */
function valuesIn(line: string, { names, marks }: LineRule): string[] | null {
  const find = (index: number, from: number) => { const { test } = marks[index]!; test.lastIndex = from; return test.exec(line); };
  let at = 0;
  if (marks[0]!.text) {
    const first = find(0, 0);
    if (first?.index !== 0) return null;
    at = first[0].length;
  }
  const values: string[] = [];
  for (let index = 0; index < names.length - 1; index += 1) {
    const mark = find(index + 1, at + 1);
    if (!mark) {
      if (!index || at >= line.length) return null;
      return [...values, line.slice(at).trim(), ...names.slice(index + 1).map(() => '')];
    }
    const value = line.slice(at, mark.index).trim();
    if (/^[:：]/u.test(marks[index + 1]!.text) && (/[:：@]/u.test(value) || value.length > 40)) return null;
    values.push(value);
    at = mark.index + mark[0].length;
  }
  const { text } = marks.at(-1)!;
  if (text && !line.endsWith(text)) return null;
  return [...values, line.slice(at, text ? line.length - text.length : undefined).trim()];
}

/** Whether a line is of the shape the block gives. */
export const fitsLine = (line: string, block: Pick<BlockFields, 'line'>) => valuesIn(line.trim(), ruleOf(block.line)) !== null;

/**
 *   @chat names=off            says something about the whole block
 *   @ada [Ada Lovelace] face=… and this about everyone called ada
 *   ada: Hello                 one line
 *     and this goes on in it   indented, or like no line at all
 *   --- later                  a line between
 *   + ❤️ 👍×2                  put on the line above
 */
export function readLines(source: string, block: Pick<BlockFields, 'name' | 'line' | 'fields'>): { given: Given; lines: Line[] } {
  const shape = ruleOf(block.line);
  const { names } = shape;
  const [first, last] = [names[0]!, names.at(-1)!];
  const given: Given = {};
  const facts = new Map<string, Given>();
  const lines: Line[] = [];
  for (const raw of source.split(/\r?\n/u)) {
    const line = raw.trim();
    if (!line) continue;
    const about = line.match(/^@([^\s:：]+)(?:\s+(.*))?$/u);
    if (about && names.length > 1) {
      const more = about[2] ?? '';
      if (about[1]!.toLowerCase() === block.name) Object.assign(given, pairsIn(more));
      else facts.set(about[1]!.toLowerCase(), { ...facts.get(about[1]!.toLowerCase()), ...pairsIn(more.replace(/^\[[^\]]+\]/u, '')), ...(/^\[([^\]]+)\]/u.test(more) ? { name: more.match(/^\[([^\]]+)\]/u)![1]! } : {}) });
      continue;
    }
    const rule = line.match(/^-{3,}\s*(.*)$/u);
    if (rule) { lines.push({ rule: true, label: rule[1]! }); continue; }
    const above = lines.at(-1);
    const on = above && !above.rule ? above : null;
    const plus = on ? line.match(REACTIONS) : null;
    if (plus) { on!.plus = [...((on!.plus as string[] | undefined) ?? []), ...[...plus[1]!.matchAll(REACTION)].map(([, emoji, count]) => (Number(count) > 1 ? `${emoji} ${count}` : emoji!))]; continue; }
    const values = /^\s/u.test(raw) && on ? null : valuesIn(line, shape);
    if (values) lines.push(Object.fromEntries(names.map((name, index) => [name, values[index]!])));
    else if (on) {
      const said = names.findLast((name) => on[name]) ?? last;
      on[said] = `${String(on[said])}\n${line}`;
    }
    else lines.push({ [last]: line });
  }
  // Whose side it is: one of those named in `me`, or else whoever speaks first.
  const me = block.fields.some(({ key }) => key === 'me') ? valuesOf(block.fields, given).me as string[] : null;
  const isMe = (who: unknown) => me!.some((one) => one.toLowerCase() === String(who).toLowerCase());
  const mine = me && !lines.some((line) => first in line && isMe(line[first])) ? lines.find((line) => first in line)?.[first] : null;
  lines.forEach((line, index) => {
    if (line.rule || names.length < 2 || !(first in line)) return;
    if (first === 'who') line.name = line.who!;
    for (const [key, value] of Object.entries(facts.get(String(line[first]).toLowerCase()) ?? {})) if (!names.includes(key)) line[key] = value;
    const before = lines[index - 1];
    if (before && !before.rule && before[first] === line[first]) line.same = true;
    if (me && (isMe(line[first]) || line[first] === mine)) line.own = true;
  });
  return { given, lines };
}

// --- Quotes -------------------------------------------------------------------------

const HEAD = /^\s*\[!([a-z][a-z0-9-]*)((?:\s+[a-z][a-z0-9-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s\]]+))*)\s*\]\s*/iu;
const DASH = /^\s*(?:—+|–|--)\s*(\S.*)$/u;

const isBreak = (node: JSONContent) => node.type === 'hardBreak' || (node.type === 'text' && node.text === '\n');
const wordsIn = (nodes: JSONContent[]) => nodes.map((node) => (node.type === 'text' ? node.text ?? '' : isBreak(node) ? '\n' : '')).join('');

/** What is in a quote besides the line it begins with, and the `— name` it may end with. */
export function readQuote(node: JSONContent, block: Pick<BlockFields, 'fields'>): { given: Given; title: string; by: string; content: JSONContent[] } {
  const [opening, ...rest] = node.content ?? [];
  const inline = opening?.content ?? [];
  const at = inline.findIndex(isBreak);
  const line = wordsIn(at < 0 ? inline : inline.slice(0, at));
  const head = line.match(HEAD);
  const given = pairsIn(head?.[2] ?? '');
  const switches = block.fields.filter(({ type }) => type === 'switch').map(({ key }) => key);
  // `[center]` is short for `center=on`.
  const title = line.slice(head?.[0].length ?? 0).replace(/\[([a-z][a-z0-9-]*)\]/giu, (whole, key: string) => {
    if (!switches.includes(key.toLowerCase())) return whole;
    given[key.toLowerCase()] = 'on';
    return '';
  }).replace(/\s+/gu, ' ').trim();
  const left = at < 0 ? [] : inline.slice(at + 1);
  const content = [...(wordsIn(left).trim() || left.some((one) => one.type !== 'text' && !isBreak(one)) ? [{ ...opening!, content: left }] : []), ...rest];
  let by = '';
  const last = content.at(-1);
  if (last?.type === 'paragraph') {
    const inside = last.content ?? [];
    const from = inside.findLastIndex(isBreak);
    const match = wordsIn(inside.slice(from + 1)).match(DASH);
    if (match && (from >= 0 || content.length > 1)) {
      by = match[1]!.trim();
      content.pop();
      if (from > 0) content.push({ ...last, content: inside.slice(0, from) });
    }
  }
  return { given, title, by, content };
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

/** The frame's address with its blanks filled in. What was left empty is left out. */
export function frameOf(pattern: string, values: Record<string, Value>): string | null {
  const filled = pattern.replace(/\{([a-z][a-z0-9-]*)\}/giu, (_, key: string) => encodeURIComponent(String(values[key.toLowerCase()] ?? '')));
  const url = URL.parse(filled);
  if (!url || url.protocol !== 'https:') return null;
  for (const [key, value] of [...url.searchParams]) if (value === '' && new RegExp(`[?&]${key.replace(/[^\w-]/gu, '\\$&')}=\\{`, 'u').test(pattern)) url.searchParams.delete(key);
  return url.href;
}
