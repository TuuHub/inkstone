// What a post can begin as, and what is put into one again and again. Both are
// texts like any other, kept apart by `keptAs`. A post begun as a template has a
// copy of its words, and goes on following its rules: how its pages look, how
// its headings count, and what it says of itself under its title. What somebody
// set in the post itself stays, and so does all of it once readers have it.

import type { JSONContent } from '@tiptap/core';

import { authorsOf, BY_LANGUAGE, isField, NEW_POST, type Fact, type Post, type PostFields, type SettingsFields } from './model.ts';
import { setUp, settled } from '../../../typst/src/setup.ts';

/** What is written in where it is used: `{date}` and `{author}`, and in a title `{n}`, see `counted`. */
export interface Blanks { date: string; author: string }
const BLANK = /\{(date|author)\}/gu;

export const blanksFor = (post: Pick<Post, 'authors'>, settings: Pick<SettingsFields, 'authors'>, lang: string, zone?: string, now = new Date()): Blanks => ({
  date: new Intl.DateTimeFormat(lang, { dateStyle: 'long', ...(zone ? { timeZone: zone } : {}) }).format(now),
  author: authorsOf(post, settings)[0]?.name ?? '',
});

export const fill = (text: string, blanks: Blanks): string => text.replace(BLANK, (_, name: keyof Blanks) => blanks[name]);

/** A text with its blanks written in. What is code stays as it is, since braces mean something there. */
export function filled(node: JSONContent, blanks: Blanks): JSONContent {
  if (node.type === 'codeBlock') return node;
  if (node.type === 'text') return node.marks?.some(({ type }) => type === 'code') ? node : { ...node, text: fill(node.text ?? '', blanks) };
  // One that held nothing but an empty blank would be a piece of text without any.
  return node.content ? { ...node, content: node.content.map((one) => filled(one, blanks)).filter((one) => one.type !== 'text' || one.text) } : node;
}

/** What makes one post that one and no other, or says who had a hand in it. */
const ITS_OWN = new Set(['authors', 'credits', 'canonical', 'space', 'under', 'order', 'slug', 'status', 'stage', 'deferred', 'publishedAt', 'archivedAt', 'keptAs', 'keptBack', 'follows', 'lang', 'langs', 'madeFrom']);

/**
 * What a post begun as this one has from it, besides its text: every field that
 * says something. `there`: it is kept in the same space, whose own fields it can
 * answer. `say`: what becomes of a line in a language. As it is, when left out.
 */
export function begunAs(template: Post, there: boolean, say: (text: string, lang: string) => string = (text) => text): Partial<PostFields> {
  const was: Record<string, unknown> = { ...NEW_POST };
  return Object.fromEntries(Object.entries(template).flatMap(([key, value]) => {
    const [name, lang] = key.split(':', 2) as [string, string | undefined];
    if (ITS_OWN.has(name) || !isField('post', key) || (name === 'own' && !there) || value === null || JSON.stringify(value) === JSON.stringify(was[name] ?? '')) return [];
    return [[key, (BY_LANGUAGE as readonly string[]).includes(name) ? say(String(value), lang ?? template.lang) : value]];
  }));
}

// --- What follows it --------------------------------------------------------------

/** What a post has from its template for as long as it follows it. */
export type Rules = Pick<PostFields, 'sheet' | 'numbering' | 'facts'>;
export const rulesOf = ({ sheet, numbering, facts }: Partial<Rules>): Rules => ({ sheet: sheet ?? null, numbering: numbering ?? '', facts: facts ?? [] });

/** What it goes by among others: `Homework {n}` is Homework. */
export const calledIn = (title: string): string => title.replace(/[\s,:，：·–—-]*\{(?:n|date|author)\}/gu, '').trim() || title.trim();

/** The next in a row: after Homework 2, `Homework {n}` is Homework 3. */
export function counted(title: string, before: readonly string[]): string {
  const [head, ...tail] = title.split('{n}');
  if (!tail.length) return title;
  const rest = tail.join('');
  const numbers = before.map((one) => (one.startsWith(head!) && one.endsWith(rest) ? one.slice(head!.length, one.length - rest.length) : '')).filter((n) => /^\d{1,6}$/u.test(n)).map(Number);
  return `${head}${Math.max(0, ...numbers) + 1}${rest}`;
}

/** A day is another one the next time. */
const DAY = /\d\s*[月日]|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}|\d.*\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b.*\d/iu;
const same = (one: string, other: string) => one.trim().toLowerCase() === other.trim().toLowerCase();

/** What is asked for, answered as it was before: a student number is typed once. `last`: those that count most first. */
export const answered = (asked: readonly Fact[], last: readonly Fact[], blanks: Blanks): Fact[] => asked.filter(({ name }) => name.trim()).map(({ name, value }) => ({
  name, value: (!value.includes('{date}') && last.find((fact) => same(fact.name, name) && fact.value.trim() && !DAY.test(fact.value))?.value) || fill(value, blanks),
}));

/** Facts for others to begin with: without the days in them. */
export const withoutDays = (facts: readonly Fact[]): Fact[] => facts.map(({ name, value }) => ({ name, value: DAY.test(value) ? '' : value }));

/** Everything that was answered in other posts, the last one first, and first of all where it was asked by the same template. */
export const answersIn = (posts: readonly Post[], template: string, not?: string): Fact[] => {
  const all = posts.filter((post) => !post.keptAs && post.id !== not && post.facts.length).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return [...all.filter((post) => post.follows === template), ...all].flatMap(({ facts }) => facts);
};

/** What of a post changes when it is to follow another template. No word of the text does, and what was answered stays so. Null for none. */
export function turnedInto(post: Pick<Post, 'facts'>, template: (Partial<Rules> & { id: string }) | null, answers: readonly Fact[], blanks: Blanks): Rules & Pick<PostFields, 'follows'> {
  const rules = rulesOf(template ?? {});
  return { ...rules, follows: template?.id ?? '', facts: answered(rules.facts, answers, blanks).map((fact) => post.facts.find(({ name, value }) => same(name, fact.name) && value.trim()) ?? fact) };
}

/** What changes in a post that follows a template, once that changed from `was` to `now`. Whatever the post has otherwise than the template had it is its own. */
export function followed(post: Rules, was: Rules, now: Rules, blanks: Blanks): Partial<Rules> {
  const set: Partial<Rules> = {};
  const [mine, before, after] = [post.sheet, was.sheet, now.sheet].map((sheet) => settled(sheet) as unknown as Record<string, unknown>) as [Record<string, unknown>, Record<string, unknown>, Record<string, unknown>];
  const moved = Object.keys({ ...before, ...after }).filter((key) => before[key] !== after[key] && mine[key] === before[key]);
  if (moved.length) set.sheet = setUp(null, { ...mine, ...Object.fromEntries(moved.map((key) => [key, after[key]])) });
  if (was.numbering !== now.numbering && post.numbering === was.numbering) set.numbering = now.numbering;
  if (JSON.stringify(was.facts) !== JSON.stringify(now.facts)) {
    const renamed = new Map(was.facts.length === now.facts.length ? was.facts.flatMap(({ name }, index) => (name.trim() && now.facts[index]!.name.trim() && !now.facts.some((fact) => same(fact.name, name)) ? [[name, now.facts[index]!.name] as const] : [])) : []);
    const own = post.facts.map((fact) => ({ ...fact, name: renamed.get(fact.name) ?? fact.name }));
    const asked = now.facts.filter(({ name }) => name.trim()).map(({ name, value }) => {
      const had = own.find((fact) => same(fact.name, name));
      const old = was.facts[now.facts.findIndex((fact) => fact.name === name)] ?? was.facts.find((fact) => same(fact.name, name));
      return !had ? { name, value: fill(value, blanks) } : old && old.value !== value && (!had.value || had.value === fill(old.value, blanks)) ? { name, value: fill(value, blanks) } : { ...had, name };
    });
    // One that is asked for no more stays where it was answered.
    const facts = [...asked, ...own.filter(({ name, value }) => value.trim() && !asked.some((fact) => same(fact.name, name)))];
    if (JSON.stringify(facts) !== JSON.stringify(post.facts)) set.facts = facts;
  }
  return set;
}

// --- Those that are there from the start ----------------------------------------

export interface BuiltIn extends Partial<Rules> { id: string; icon: string; title: string; content: JSONContent[] }

const words = (said: string): JSONContent[] => (said ? [{ type: 'text', text: said }] : []);
const p = (): JSONContent => ({ type: 'paragraph' });
const h = (said = ''): JSONContent => ({ type: 'heading', attrs: { level: 2 }, content: words(said) });
const bullets = (): JSONContent => ({ type: 'bulletList', content: [{ type: 'listItem', content: [p()] }] });
const tasks = (): JSONContent => ({ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [p()] }] });
const sections = (...named: string[]): JSONContent[] => named.flatMap((name) => [h(name), p()]);
const facts = (...all: string[]): Fact[] => all.map((one) => { const [name, value = ''] = one.split('='); return { name: name!, value }; });

const EN = {
  homework: 'Homework {n}', asked: ['Course', 'Name={author}', 'Student number', 'Due'],
  report: 'Lab report', reported: ['Course', 'Name={author}', 'Student number', 'Date={date}'], parts: ['Aim', 'Method', 'Results', 'Discussion', 'Conclusion'],
  meeting: 'Meeting notes', met: ['Date={date}', 'Present'], agenda: 'Agenda', decisions: 'Decisions', todo: 'To do',
};
const ZH: typeof EN = {
  homework: '作业 {n}', asked: ['课程', '姓名={author}', '学号', '截止'],
  report: '实验报告', reported: ['课程', '姓名={author}', '学号', '日期={date}'], parts: ['目的', '方法', '结果', '讨论', '结论'],
  meeting: '会议记录', met: ['时间={date}', '出席'], agenda: '议程', decisions: '决定', todo: '待办',
};
const JA: typeof EN = {
  homework: '課題{n}', asked: ['科目', '氏名={author}', '学籍番号', '提出期限'],
  report: '実験レポート', reported: ['科目', '氏名={author}', '学籍番号', '日付={date}'], parts: ['目的', '方法', '結果', '考察', '結論'],
  meeting: '議事録', met: ['日時={date}', '出席者'], agenda: '議題', decisions: '決定事項', todo: 'ToDo',
};

/** Few, and each to be written over: an example of what one can hold as much as a help. */
export function builtIns(lang: string): BuiltIn[] {
  const say = /^zh\b/iu.test(lang) ? ZH : /^ja\b/iu.test(lang) ? JA : EN;
  return [
    { id: 'homework', icon: 'book', title: say.homework, sheet: { look: 'worksheet' }, numbering: 'questions', facts: facts(...say.asked), content: sections('', '', '') },
    { id: 'report', icon: 'chart', title: say.report, sheet: { look: 'academic' }, numbering: 'sections', facts: facts(...say.reported), content: sections(...say.parts) },
    {
      id: 'meeting', icon: 'people', title: say.meeting, facts: facts(...say.met),
      content: [h(say.agenda), bullets(), h(say.decisions), bullets(), h(say.todo), tasks()],
    },
  ];
}
