// Reading `[!…]` marks: which paragraphs are one, and what is wrong with one
// that will not work, in words a writer can act on.

import type { DirectiveGrammar } from './grammar.ts';

const FULL_WIDTH_RE = /^\s*[[【［]\s*[!！]\s*([a-z]*)/iu;
const NAME_RE = /^\s*\[!\s*([a-z][a-z0-9-]*)?/iu;
const WHOLE_RE = /^\s*\[!([a-z][a-z0-9-]*)(?:\s+((?:[^"'\]]|"[^"]*"|'[^']*')*))?\]\s*$/iu;
const ATTRIBUTE_RE = /([a-z][a-z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+))/iuy;

export interface DirectiveRead {
  name: string;
  attributes: Record<string, string>;
}

export type DirectiveCheck =
  | { status: 'none' }
  | { status: 'ok'; directive: DirectiveRead }
  | { status: 'bad'; message: string };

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

function readAttributes(raw: string): Record<string, string> | string {
  const attributes: Record<string, string> = {};
  let cursor = 0;
  for (;;) {
    cursor += raw.slice(cursor).match(/^\s*/u)![0].length;
    if (cursor >= raw.length) return attributes;
    ATTRIBUTE_RE.lastIndex = cursor;
    const match = ATTRIBUTE_RE.exec(raw);
    const empty = match ? null : raw.slice(cursor).match(/^([a-z][a-z0-9-]*)\s*=\s*(?:$|(?=[a-z][a-z0-9-]*\s*=))/iu)?.[1];
    if (empty) return `${empty} 还没填。`;
    if (!match) return `「${raw.slice(cursor).split(/\s/u)[0]}」读不懂，要写成 名字=值。`;
    const name = match[1]!.toLowerCase();
    if (Object.hasOwn(attributes, name)) return `${name} 写了两遍。`;
    // Curly quotes around a value; inside straight ones they are part of the text.
    if (/^[“”]/u.test(match[4] ?? '')) return '引号要用半角的 "。';
    attributes[name] = match[2] ?? match[3] ?? match[4] ?? '';
    cursor = ATTRIBUTE_RE.lastIndex;
  }
}

/** Checks one paragraph's text. `none` means it is prose, not a directive. */
export function checkDirective(text: string, rules: DirectiveGrammar): DirectiveCheck {
  const names = Object.keys(rules);

  const opening = text.match(NAME_RE);
  if (!opening) {
    const wide = text.match(FULL_WIDTH_RE);
    // `【！` alone is a person writing; with a known name after it, a slip.
    if (wide?.[1] && nearest(wide[1], names)) {
      return { status: 'bad', message: `括号和叹号要用半角，写成 [!${nearest(wide[1], names)} …]。` };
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
      message: guess ? `没有 ${name}，是不是 ${guess}？` : `没有 ${name} 这个标记，发布时会原样显示。`,
    };
  }
  // A poem's marker opens a line of its own title; the rest is verse.
  if (rule.kind === 'inline') return { status: 'ok', directive: { name, attributes: {} } };

  const whole = text.match(WHOLE_RE);
  if (!whole) {
    if (/=\s*[“”]/u.test(text)) return { status: 'bad', message: '引号要用半角的 "。' };
    if (((text.match(/"/gu)?.length ?? 0) % 2) === 1) return { status: 'bad', message: '少了一个引号。' };
    if (!text.includes(']')) return { status: 'bad', message: '少了结尾的 ]。' };
    return { status: 'bad', message: '标记要单独占一段，前后不能有别的字。' };
  }

  const attributes = readAttributes(whole[2] ?? '');
  if (typeof attributes === 'string') return { status: 'bad', message: attributes };

  const allowed = rule.attributes ?? {};
  for (const key of Object.keys(attributes)) {
    if (Object.hasOwn(allowed, key)) continue;
    const guess = nearest(key, Object.keys(allowed));
    return { status: 'bad', message: guess ? `没有 ${key}，是不是 ${guess}？` : `${name} 不认识 ${key}。` };
  }
  for (const [key, spec] of Object.entries(allowed)) {
    const value = attributes[key];
    if (value === undefined) {
      if (spec.required) return { status: 'bad', message: `${name} 少了 ${key}。` };
      continue;
    }
    if (spec.minLength && value.trim().length < spec.minLength) return { status: 'bad', message: `${key} 是空的。` };
    if (spec.pattern && !new RegExp(spec.pattern, 'u').test(value)) {
      return { status: 'bad', message: `${key} 不该是「${value}」。` };
    }
    if (spec.enum && !spec.enum.includes(value)) {
      return { status: 'bad', message: `${key} 只能是 ${spec.enum.join('、')}。` };
    }
    if (spec.max !== undefined && Number(value) > spec.max) return { status: 'bad', message: `${key} 太大了。` };
  }
  for (const group of rule.exactlyOneOf ?? []) {
    const given = group.filter((key) => attributes[key] !== undefined);
    if (given.length === 0) return { status: 'bad', message: `${name} 少了 ${group.join(' 或 ')}。` };
    if (given.length > 1) return { status: 'bad', message: `${given.join(' 和 ')} 只能留一个。` };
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
