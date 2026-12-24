// The little language a block is drawn in: HTML with blanks. It can fill in,
// leave out and repeat, and nothing else.
//
//   {{name}}                          what was filled in there
//   {{stars score}}                   ★★★★
//   {{host link}}                     example.com
//   {{#if photo}} … {{else}} … {{/if}}
//   {{#if who in me}}  {{#if size = large}}  {{#if not photo}}  {{#if face is address}}
//   {{#each lines}} … {{/each}}       within it, the names of one line; {{it}} for a plain list
//   {{content}}                       the text the block holds
//   {{chat}}                          its lines as a conversation, in bubbles

import { t } from '../words.ts';
import { BREAK, escapeHtml } from './safe.ts';

export type Value = string | number | boolean | null | undefined | Value[] | { [name: string]: Value };
export type Scope = { [name: string]: Value };

/** Holds the place of `{{chat}}` until `safeHtml` puts it in. */
export const CHAT = '\uE000chat';

type Term = { name: string } | { word: string };
interface Test { not: boolean; left: string; op: '' | '=' | '!=' | 'in' | 'is'; right: Term | null }
type Part =
  | { kind: 'words'; words: string }
  | { kind: 'blank'; name: string; helper: string }
  | { kind: 'if'; test: Test; then: Part[]; other: Part[] }
  | { kind: 'each'; name: string; parts: Part[] };

export class TemplateError extends Error {
  constructor(message: string, readonly line: number) { super(message); }
}

const HELPERS: Record<string, (value: Value) => string> = {
  stars: (value) => '★'.repeat(Math.max(0, Math.min(10, Math.round(Number(value) || 0)))),
  host: (value) => URL.parse(String(value ?? ''))?.hostname.replace(/^www\./u, '') ?? '',
};
const NAME = '[a-zA-Z][a-zA-Z0-9-]*';
const BLANK = new RegExp(`^(?:(${Object.keys(HELPERS).join('|')})\\s+)?(${NAME})$`, 'u');
const TEST = new RegExp(`^(not\\s+)?(${NAME})(?:\\s*(=|!=|\\bin\\b|\\bis\\b)\\s*(?:"([^"]*)"|(\\S+)))?$`, 'u');

const kept = new Map<string, Part[]>();

/** Throws a TemplateError that says what is wrong with it, and where. */
export function readTemplate(source: string): Part[] {
  const known = kept.get(source);
  if (known) return known;
  const root: Part[] = [];
  const open: { kind: 'if' | 'each'; line: number; into: Part[]; part: Extract<Part, { kind: 'if' | 'each' }> }[] = [];
  const now = () => open.at(-1)?.into ?? root;
  let at = 0;
  const line = (index: number) => source.slice(0, index).split('\n').length;
  while (at < source.length) {
    const from = source.indexOf('{{', at);
    const words = source.slice(at, from < 0 ? undefined : from);
    if (words) now().push({ kind: 'words', words });
    if (from < 0) break;
    const to = source.indexOf('}}', from);
    if (to < 0) throw new TemplateError(t('{mark} is not closed', { mark: '{{' }), line(from));
    const said = source.slice(from + 2, to).trim();
    at = to + 2;
    const wrong = (message: string): never => { throw new TemplateError(message, line(from)); };
    const [, word = '', rest = ''] = said.match(/^([#/]?[a-z]*)\s*([\s\S]*)$/u) ?? [];
    if (word === '#if') {
      const match = rest.match(TEST);
      if (!match) return wrong(t('Cannot read “{text}”', { text: `{{${said}}}` }));
      const [, not, left, op = '', quoted, bare] = match;
      const right: Term | null = !op ? null : quoted !== undefined ? { word: quoted } : op === 'in' ? { name: bare! } : { word: bare! };
      if (op === 'is' && (right as { word: string }).word !== 'address') wrong(t('Cannot read “{text}”', { text: `{{${said}}}` }));
      const part: Part = { kind: 'if', test: { not: Boolean(not), left: left!, op: op as Test['op'], right }, then: [], other: [] };
      now().push(part);
      open.push({ kind: 'if', line: line(from), into: part.then, part });
    } else if (word === '#each') {
      if (!new RegExp(`^${NAME}$`, 'u').test(rest)) wrong(t('Cannot read “{text}”', { text: `{{${said}}}` }));
      const part: Part = { kind: 'each', name: rest, parts: [] };
      now().push(part);
      open.push({ kind: 'each', line: line(from), into: part.parts, part });
    } else if (said === 'else') {
      const last = open.at(-1);
      if (last?.part.kind !== 'if' || last.into === last.part.other) return wrong(t('{mark} has no beginning', { mark: '{{else}}' }));
      last.into = last.part.other;
    } else if (said === '/if' || said === '/each') {
      if (open.at(-1)?.kind !== said.slice(1)) wrong(t('{mark} has no beginning', { mark: `{{${said}}}` }));
      open.pop();
    } else {
      const match = said.match(BLANK);
      if (!match) return wrong(t('Cannot read “{text}”', { text: `{{${said}}}` }));
      now().push({ kind: 'blank', name: match[2]!, helper: match[1] ?? '' });
    }
  }
  const left = open.at(-1);
  if (left) throw new TemplateError(t('{mark} is not closed', { mark: `{{#${left.kind}}}` }), left.line);
  kept.set(source, root);
  if (kept.size > 200) kept.delete(kept.keys().next().value!);
  return root;
}

/** Every name a template asks for outside of what repeats, and what it repeats. */
export function namesIn(source: string): Set<string> {
  const names = new Set<string>();
  const walk = (parts: Part[], inside: boolean) => {
    for (const part of parts) {
      if (part.kind === 'blank') { if (!inside) names.add(part.name); }
      else if (part.kind === 'each') { if (!inside) names.add(part.name); walk(part.parts, true); }
      else if (part.kind === 'if') {
        if (!inside) names.add(part.test.left);
        if (!inside && part.test.right && 'name' in part.test.right) names.add(part.test.right.name);
        walk(part.then, inside);
        walk(part.other, inside);
      }
    }
  };
  walk(readTemplate(source), false);
  return names;
}

const isThere = (value: Value) => (Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && value !== false && value !== '' && value !== 'off');
const said = (value: Value): string => (Array.isArray(value) ? value.map(said).join(', ') : value === null || value === undefined || typeof value === 'object' || typeof value === 'boolean' ? '' : String(value));

/** What comes out still has to go through `safeHtml`, which also puts the content in. */
export function fill(source: string, scope: Scope): string {
  const find = (scopes: Scope[], name: string): Value => scopes.find((one) => Object.hasOwn(one, name))?.[name];
  const holds = ({ not, left, op, right }: Test, scopes: Scope[]): boolean => {
    const value = find(scopes, left);
    const other = right && ('name' in right ? find(scopes, right.name) : right.word);
    const yes = op === '=' ? said(value) === said(other) : op === '!=' ? said(value) !== said(other)
      : op === 'in' ? (Array.isArray(other) ? other.map(said) : said(other).split(/\s*[,，、]\s*/u)).some((one) => one !== '' && one.toLowerCase() === said(value).toLowerCase())
        : op === 'is' ? /^(?:https?:\/\/|\/(?!\/))\S+$/iu.test(said(value)) : isThere(value);
    return yes !== not;
  };
  const draw = (parts: Part[], scopes: Scope[]): string => parts.map((part) => {
    if (part.kind === 'words') return part.words;
    if (part.kind === 'blank') {
      const value = find(scopes, part.name);
      if (part.name === 'content' && !part.helper) return typeof value === 'string' ? value : '';
      if (value === CHAT) return CHAT;
      return escapeHtml(part.helper ? HELPERS[part.helper]!(value) : said(value)).replace(/[\uE000-\uE01F]/gu, '').replace(/\r?\n/gu, BREAK);
    }
    if (part.kind === 'if') return draw(holds(part.test, scopes) ? part.then : part.other, scopes);
    const list = find(scopes, part.name);
    return (Array.isArray(list) ? list : isThere(list) ? [list] : []).map((one, index) => {
      const item: Scope = typeof one === 'object' && one !== null && !Array.isArray(one) ? { ...one } : { it: one };
      return draw(part.parts, [{ ...item, number: index + 1 }, ...scopes]);
    }).join('');
  }).join('');
  return draw(readTemplate(source), [scope]);
}
