// Whoever was away hears what came of it all, in fewer words than it took, and
// has the same before them as somebody who heard every one of them.

import { expect, test } from 'bun:test';

import { openDatabase } from '#core/server/machine.ts';
import { Sight } from '#core/server/people.ts';
import { Store } from '#core/server/store.ts';
import { LENT, NEW, type ModelName } from '#core/shared/model.ts';
import type { Op, SyncAction } from '#core/shared/protocol.ts';

type Fields = Record<string, unknown>;
const ONE = 'p_00000000-0000-4000-8000-000000000001';
const people = {
  all: { id: 'owner', spaces: null, places: {}, agents: true },
  one: { id: ONE, spaces: ['space-a'], places: {}, agents: false },
  lent: { id: 'p_00000000-0000-4000-8000-000000000002', spaces: [], places: { 'post-1': { may: 'read' as const, since: null }, 'post-2': { may: 'write' as const, since: null } }, agents: false },
};
type Who = ConstructorParameters<typeof Sight>[1];
const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

/** What a page has, by kind and id. */
type Page = Map<string, Fields>;
const page = (sight: Sight): Page => new Map(sight.records().map(({ model, record }) => [`${model}/${record.id}`, structuredClone(record) as Fields]));
/** As the page does it: each number once, and one field over the other. */
function take(has: Page, at: number, actions: SyncAction[]): Page {
  const now = new Map(has);
  for (const { sync, model, record, op, set } of actions) {
    if (sync <= at) continue;
    at = sync;
    const key = `${model}/${record}`;
    if (op === 'delete') now.delete(key); else now.set(key, { ...(now.get(key) ?? { ...NEW[model as keyof typeof NEW], id: record }), ...set, id: record });
  }
  // The space that lent posts seem to be in is as old as any of them.
  for (const id of Object.values(LENT)) if (now.has(`space/${id}`)) now.set(`space/${id}`, { ...now.get(`space/${id}`), createdAt: '', updatedAt: '' });
  return now;
}

for (const seed of [1, 2, 3, 4, 5, 6]) {
  test(`it comes to the same, whatever happened (${seed})`, () => {
    const roll = dice(seed);
    const one = <Of>(all: readonly Of[]): Of => all[Math.floor(roll() * all.length)]!;
    const store = new Store(openDatabase(':memory:'));
    const sent = new Map<string, { sync: number; id: string }[]>();
    const change = (by: string, model: ModelName, op: Op, record: string, set: Fields = {}) => {
      const id = crypto.randomUUID();
      const done = store.apply({ id, model, record, op, set, at: new Date().toISOString() } as never, by, true);
      if ('sync' in done) sent.set(by, [...(sent.get(by) ?? []), { sync: done.sync, id }]);
    };
    for (const id of ['space-a', 'space-b']) change('owner', 'space', 'create', id, { kind: 'notes', name: id });
    for (const id of ['tag-a', 'tag-b']) change('owner', 'tag', 'create', id, { name: id });
    const posts = Array.from({ length: 8 }, (_, n) => `post-${n}`);
    const step = () => {
      const [by, post] = [one(['owner', 'owner', ONE, 'Helper']), one(posts)];
      const what = roll();
      if (!store.has('post', post)) change(by, 'post', 'create', post, { title: post, space: one(['space-a', 'space-b']) });
      else if (what < 0.5) change(by, 'post', 'update', post, { title: `t${roll()}` });
      else if (what < 0.6) change(by, 'post', 'update', post, { tags: [one(['tag-a', 'tag-b'])] });
      else if (what < 0.75) change(by, 'post', 'update', post, { space: one(['space-a', 'space-b']) });
      else if (what < 0.85) change(by, 'remark', 'create', `remark-${Math.floor(roll() * 1e6)}`, { post, body: post, text: 'x', by });
      else if (what < 0.9) change(by, 'space', 'update', one(['space-a', 'space-b']), roll() < 0.5 ? { name: `s${roll()}` } : { kind: one(['notes', 'site']) });
      else if (what < 0.93) change('owner', 'settings', 'update', 'settings', { name: `n${roll()}` });
      else change(by, 'post', 'delete', post);
    };
    for (let n = 0; n < 40; n += 1) step();
    const sights = Object.values(people).map((who) => new Sight(store, who as unknown as Who));
    const left: { at: number; has: Page[] }[] = [];
    for (let n = 0; n < 200; n += 1) {
      if (n % 25 === 0) left.push({ at: store.last(), has: sights.map(page) });
      step();
      if (n % 10) continue;
      for (const { at, has } of left) {
        for (const [index, sight] of sights.entries()) {
          const missed = JSON.parse(sight.missed(at).said) as SyncAction[];
          const every = sight.actions(store.since(at));
          expect(take(has[index]!, at, missed)).toEqual(take(has[index]!, at, every));
          const news = missed.filter(({ sync }) => sync > at);
          expect(news.map(({ sync }) => sync)).toEqual(news.map(({ sync }) => sync).sort((a, b) => a - b));
          // It hears of each of its own that got here, and of nobody else's.
          const me = Object.values(people)[index]!.id;
          expect(missed.flatMap(({ tx }) => tx ?? [])).toEqual(every.flatMap(({ tx, by }) => (tx && by === me ? [tx] : [])));
          expect(missed.filter(({ made, by }) => made && by !== me)).toEqual([]);
        }
      }
    }
    // Two of them to one post are one.
    const at = store.last();
    change('owner', 'post', 'create', 'post-new-1', { title: 'A' });
    for (const title of ['B', 'C']) change('Helper', 'post', 'update', 'post-new-1', { title });
    expect(store.missed(at).actions).toEqual([expect.objectContaining({ op: 'create', record: 'post-new-1', set: expect.objectContaining({ title: 'C' }) })]);
  });
}

test('what was undone is not told', () => {
  const store = new Store(openDatabase(':memory:'));
  const change = (title: string) => store.apply({ id: crypto.randomUUID(), model: 'post', record: 'post-a', op: store.has('post', 'post-a') ? 'update' : 'create', set: { title }, at: new Date().toISOString() }, 'owner');
  change('A');
  const at = store.last();
  change('B');
  const told = () => store.missed(at).actions.map(({ set }) => set.title);
  expect(told()).toEqual(['B']);
  expect(() => store.db.transaction(() => { change('C'); expect(told()).toEqual(['C']); throw new Error('no'); })()).toThrow('no');
  expect(told()).toEqual(['B']);
  change('D');
  expect(told()).toEqual(['D']);
});
