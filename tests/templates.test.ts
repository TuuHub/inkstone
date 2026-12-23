// What is kept to be used again: templates that a post begins as, and snippets.
// They are texts like any other, but in no list of posts, and never go out.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { NEW_POST, type Post } from '#core/shared/model.ts';
import { isSetup } from '#core/shared/sheet.ts';
import { begunAs, blanksFor, builtIns, filled } from '#core/shared/templates.ts';
import { Place } from './fakes.ts';

type Any = Record<string, any>;
const at = new Place();
beforeAll(async () => {
  writeFileSync(join(at.folder, 'index.html'), '<title></title>');
  await at.start();
});
afterAll(() => at.stop());

const post = (more: Partial<Post>): Post => ({ ...NEW_POST, id: 'one', ...more }) as Post;
const agent = () => at.up!.app.auth.addAgent(crypto.randomUUID(), 'publish').agent as Any;
/** An operation, as it is asked for over HTTP, and why it was not done. */
const ask = async (by: Any, name: string, input: Any): Promise<Any> => {
  const { result } = await at.up!.app.agents.answer({ method: 'tools/call', params: { name, arguments: input } }, by) as Any;
  const said = result.content[0].text as string;
  if (result.isError) throw new Error(said);
  return JSON.parse(said) as Any;
};

test('what is written in where it is used', () => {
  const now = new Date('2026-03-04T12:00:00Z');
  const blanks = blanksFor({ authors: [] }, { authors: [{ id: 'a', name: 'Ada', url: '', avatar: '', bio: '' }] }, 'en', 'UTC', now);
  expect(blanks).toEqual({ date: 'March 4, 2026', author: 'Ada' });
  const text = (said: string, ...marks: string[]) => ({ type: 'text', text: said, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
  const doc = { type: 'doc', content: [
    { type: 'paragraph', content: [text('{author}, {date}, {title}', 'bold')] },
    { type: 'paragraph', content: [text('{date}', 'code')] },
    { type: 'codeBlock', content: [text('{author}')] },
  ] };
  expect(filled(doc, blanks)).toEqual({ ...doc, content: [{ type: 'paragraph', content: [text('Ada, March 4, 2026, {title}', 'bold')] }, ...doc.content.slice(1)] });
  // Nobody to name leaves no piece of text without any.
  expect(filled({ type: 'paragraph', content: [text('{author}')] }, { ...blanks, author: '' })).toEqual({ type: 'paragraph', content: [] });
});

test('a post begins with what a template says, and not with what makes it that one', () => {
  const template = { ...post({}),
    keptAs: 'template', title: 'Week of {date}', 'title:zh': '{date}一周', excerpt: '', tags: ['t'], authors: ['a'], slug: 'week', space: 's', under: 'u',
    lang: 'en', langs: ['zh'], 'own:rain': 4, visibility: 'unlisted',
  } as unknown as Post;
  const say = (text: string, lang: string) => text.replace('{date}', lang);
  expect(begunAs(template, true, say)).toEqual({ title: 'Week of en', 'title:zh': 'zh一周', tags: ['t'], 'own:rain': 4, visibility: 'unlisted' } as Partial<Record<string, unknown>> as Partial<Post>);
  expect(begunAs({ ...template, sheet: { header: '{author}' } }, true, say).sheet).toEqual({ header: '{author}' });
  expect(begunAs(template, false)).not.toHaveProperty('own:rain');
});

test('those that are there from the start fit into a text', () => {
  const { schema } = at.up!.app.texts;
  for (const lang of ['en', 'zh', 'zh-Hant', 'de']) for (const { content, sheet } of builtIns(lang)) {
    schema.nodeFromJSON({ type: 'doc', content }).check();
    expect(isSetup(sheet ?? null)).toBe(true);
  }
  expect(builtIns('zh').map(({ title }) => title)).toEqual(['作业 {n}', '实验报告', '会议记录']);
});

test('an agent keeps one, finds it, and begins a post as it', async () => {
  const wren = agent();
  const kept = await ask(wren, 'create_post', { title: 'Week of {date}', markdown: '## Rain\n\nBy {author}.', excerpt: 'A week', kept_as: 'template' });
  const { id } = at.store.list('post').find(({ title }: Any) => title === 'Week of {date}');
  expect(JSON.stringify(kept)).toContain('template');
  // It is in no list of posts, and never goes out.
  expect((await ask(wren, 'list_posts', {})).posts ?? []).toEqual([]);
  const { posts } = await ask(wren, 'list_posts', { kept_as: 'template' });
  expect(posts).toMatchObject([{ id, kind: 'template' }]);
  expect(posts[0]).not.toHaveProperty('status');
  expect((await ask(wren, 'list_posts', { kept_as: 'snippet' })).posts).toEqual([]);
  expect(ask(wren, 'publish_post', { post: id })).rejects.toThrow('never goes out');

  await ask(wren, 'create_post', { title: 'The first week', from: id });
  const first = at.store.list('post').find(({ title }: Any) => title === 'The first week');
  expect(first).toMatchObject({ excerpt: 'A week', status: 'draft' });
  expect(first.keptAs).toBeUndefined();
  expect(at.text(first.id)).toContain('Rain|By ');
  expect(at.text(first.id)).not.toContain('{author}');
  expect(at.text(id)).toContain('{author}');
  // Begun only as what is a template.
  expect(ask(wren, 'create_post', { title: 'T', from: first.id })).rejects.toThrow('is no template');
});

test('what something is kept as stays, and nothing lies under it', () => {
  const { store } = at;
  const change = (record: string, op: string, set: Any) => store.apply({ id: crypto.randomUUID(), model: 'post', record, op, set, at: new Date().toISOString() });
  expect(change('kept-one', 'create', { keptAs: 'snippet', title: 'Sign-off', space: 'default' })).not.toHaveProperty('refused');
  expect(change('plain-one', 'create', { title: 'Plain', space: 'default' })).not.toHaveProperty('refused');
  expect(change('odd-one', 'create', { keptAs: 'drawer', space: 'default' })).toHaveProperty('refused');
  expect(change('kept-one', 'update', { title: 'Goodbye' })).not.toHaveProperty('refused');
  expect(change('plain-one', 'update', { keptAs: 'template' })).toHaveProperty('refused');
  expect(change('plain-one', 'update', { under: 'kept-one' })).toHaveProperty('refused');
  expect(store.kindOf(store.get('post', 'kept-one'))).toBe('notes');
});

test('it is told apart in a copy of everything', async () => {
  const answer = await fetch(`${at.origin}/api/export`, { headers: { cookie: at.cookie } });
  expect(answer.status).toBe(200);
  const names = new TextDecoder('latin1').decode(await answer.arrayBuffer());
  expect(names).toMatch(/templates\/[^/]*\.md/u);
  expect(names).toMatch(/snippets\/[^/]*\.md/u);
});
