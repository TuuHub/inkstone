// What went wrong without a word: something somebody wrote was gone, or readers got something else than was written.

import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import * as Y from 'yjs';

import { isInside } from '#core/server/face.ts';
import { Hooks } from '#core/server/hooks.ts';
import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import { Schedule } from '#core/server/schedule.ts';
import { safeHtml } from '#core/shared/blocks/safe.ts';
import { MAIN, slugify } from '#core/shared/model.ts';
import { Texts } from '#core/server/text.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const { app, server } = start(readConfig({ PORT: '0', ORIGIN: 'http://localhost:4790' }, folder), { db: openDatabase(':memory:'), dist: folder });
afterAll(() => void server.stop(true));
const { store, texts, releases } = app;
let made = 0;
const apply = (model: 'post' | 'tag', record: string, op: 'create' | 'update', set: Record<string, unknown>, by = 'owner', was?: Record<string, unknown>) =>
  expect(store.apply({ id: `change-${made += 1}`, model, record, op, set, was, at: new Date().toISOString() }, by)).not.toHaveProperty('refused');

describe('two who changed one post', () => {
  /** What Ann and Ben each made of it, hers after his, both having seen it as it was. */
  const both = (id: string, was: Record<string, unknown>, ann: Record<string, unknown>, ben: Record<string, unknown>) => {
    apply('post', id, 'create', { title: 'Soup', lang: 'en', ...was });
    apply('post', id, 'update', ben, 'owner', was);
    apply('post', id, 'update', ann, 'owner', was);
    return { post: store.get('post', id)!, beside: store.list('remark').filter((remark) => remark.post === id).map(({ wish }) => wish?.words) };
  };

  test('a title that would get too long is one of theirs, and the other is beside it', () => {
    const [was, ann, ben] = ['a'.repeat(400), 'b'.repeat(60), 'c'.repeat(60)];
    const { post, beside } = both('post-long', { title: was }, { title: `${ann} ${was}` }, { title: `${was} ${ben}` });
    expect([post.title, beside]).toEqual([`${ann} ${was}`, [`${was} ${ben}`]]);
  });

  test('a fact that one filled in stays when the other took the empty one away', () => {
    const { post } = both('post-fact', { facts: [{ name: 'Course', value: '' }] }, { facts: [{ name: 'Course', value: 'Physics' }] }, { facts: [] });
    expect(post.facts).toEqual([{ name: 'Course', value: 'Physics' }]);
  });
});

describe('a post that waits for its time', () => {
  const HOUR = 3_600_000;
  const schedule = new Schedule(store, releases, (by) => by === 'owner');
  const say = (id: string, markdown: string, by: string) => store.write(id, texts.difference(store.doc(id), texts.piece(markdown))!, by);
  const at = () => new Date(Date.now() + HOUR).toISOString();
  const draft = (id: string) => { apply('post', id, 'create', { title: id, slug: id, lang: 'en' }); say(id, 'Words.', 'owner'); };
  const run = () => schedule.run(Date.now() + HOUR + 200_000);

  test('stays in when somebody else wrote in it while the time was chosen', async () => {
    draft('while-chosen');
    draft('while-chosen-too');
    const chosen = [schedule.set('while-chosen', at(), 'owner'), schedule.set('while-chosen-too', at(), 'owner')];
    say('while-chosen', 'Buy this now.', 'Quill');
    await Promise.all(chosen);
    expect(store.get('post', 'while-chosen')!.due!.held).toEqual(['Quill']);
    await run();
    expect([releases.publishedAs('while-chosen', MAIN), store.get('post', 'while-chosen')!.due!.trouble]).toEqual([null, 'changed']);
    expect(releases.publishedAs('while-chosen-too', MAIN)).not.toBeNull();
  });

  test('stays in when somebody who may not publish gave one of its tags another name', async () => {
    apply('tag', 'tag-worn', 'create', { name: 'Weather', slug: 'weather' });
    for (const id of ['with-tag', 'without']) draft(id);
    apply('post', 'with-tag', 'update', { tags: ['tag-worn'] });
    for (const id of ['with-tag', 'without']) await schedule.set(id, at(), 'owner');
    apply('tag', 'tag-worn', 'update', { name: 'Weather and wind' });
    expect(store.get('post', 'with-tag')!.due!.held).toEqual([]);
    apply('tag', 'tag-worn', 'update', { name: 'Buy this' }, 'Quill');
    await run();
    expect([releases.publishedAs('with-tag', MAIN), store.get('post', 'with-tag')!.due!.held]).toEqual([null, ['Quill']]);
    expect(releases.publishedAs('without', MAIN)).not.toBeNull();
  });
});

test('the description of a picture is read once', () => {
  const plain = new Texts([]);
  const read = (tag: string) => plain.fromMarkdown(`see ${tag} here`, plain.read(new Y.Doc())).child(1).attrs as { alt: string; src: string };
  expect(['a &amp;quot; b', 'x &lt;y&gt; &#39;z', 'Tom &amp; Jo', '&euro; &#0;'].map((alt) => read(`<img src="https://a.test/x.png" alt="${alt}">`).alt)).toEqual(['a &quot; b', "x <y> 'z", 'Tom & Jo', '&euro; &#0;']);
  // An address keeps what only looks like the name of a sign.
  expect(read('<img src="https://a.test/x.png?a=1&amp;lt=2&copy=3" alt="">').src).toBe('https://a.test/x.png?a=1&lt=2&copy=3');
});

test('an address made of a title has whole letters, and those of another style', () => {
  const long = slugify(`a${'𠀀'.repeat(60)}`);
  expect([long.isWellFormed(), long.length]).toEqual([true, 119]);
  expect([slugify('𝐇𝐞𝐥𝐥𝐨 𝐖𝐨𝐫𝐥𝐝'), slugify('№ 5'), slugify('İstanbul'), slugify('Ｆｕｌｌ width')]).toEqual(['hello-world', 'no-5', 'istanbul', 'full-width']);
});

test('sites at WordPress.com are out in the world, and what is around the server is not', () => {
  expect(['192.0.78.9', '192.0.66.2'].filter(isInside)).toEqual([]);
  expect(['192.0.0.1', '192.0.2.5', '192.168.1.1', '10.0.0.1', '127.0.0.1', '169.254.169.254', '::ffff:192.0.0.8'].filter((one) => !isInside(one))).toEqual([]);
});

test('a block does not end the list item or the cell it lies in', () => {
  const inside = (page: string, block: string) => new JSDOM(page.replaceAll('*', () => safeHtml(block, 'x-'))).window.document;
  const list = inside('<ul><li><div id="box">*</div></li><li>next</li></ul>', '<li class="a">x</li><li>y');
  expect([list.querySelectorAll('body > ul > li').length, list.querySelector('#box')!.textContent, list.querySelector('#box > .x-a')!.tagName]).toEqual([2, 'xy', 'DIV']);
  const table = inside('<table><tbody><tr><td><div id="box">*</div></td><td>next</td></tr></tbody></table>', '<tr><td>x</td></tr><col><caption>y</caption>');
  expect([table.querySelectorAll('td').length, table.querySelector('#box')!.textContent]).toEqual([2, 'xy']);
  // In a list or a table of its own it is what it says.
  expect(safeHtml('<ul><li>x</li></ul><table><tr><td>y</td></tr></table>', 'x-')).toBe('<ul><li>x</li></ul><table><tr><td>y</td></tr></table>');
});

test('an agent that asks to be told anew hears nothing from before that', async () => {
  const db = openDatabase(':memory:');
  let things = 1;
  const told: number[] = [];
  let answer = () => {};
  const send = async (_address: string, _headers: object, body: string) => {
    const said = JSON.parse(body) as { type?: string; challenge?: string; thing: number };
    if (said.type === 'verification') return { status: 200, text: JSON.stringify({ challenge: said.challenge }) };
    told.push(said.thing);
    await new Promise<void>((resolve) => { answer = resolve; });
    return { status: 200, text: '' };
  };
  const hooks = new Hooks(db, (hook) => (hook.told < things ? { event: { eventId: `e${hook.told + 1}`, thing: hook.told + 1 }, at: hook.told + 1 } : { event: null, at: things }), () => undefined, () => undefined, send as never);
  const hook = { id: 'sub_one', agent: 'Quill', name: 'post', wanted: {}, url: 'https://quill.example/hook', secret: `whsec_${Buffer.alloc(32, 1).toString('base64')}`, told: 0 };
  await hooks.add(hook, undefined);
  await Bun.sleep(5);
  expect(told).toEqual([1]);
  things = 3;
  hooks.remove(hook.id);
  await hooks.add({ ...hook, told: 3 }, undefined);
  answer();
  await Bun.sleep(20);
  expect(told).toEqual([1]);
});
