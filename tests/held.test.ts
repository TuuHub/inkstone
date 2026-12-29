// What is held in memory is what lies in the database, whoever changed it and
// whatever was undone.

import { expect, test } from 'bun:test';
import * as Y from 'yjs';

import { openDatabase } from '#core/server/machine.ts';
import { Kept } from '#core/server/held.ts';
import { Out } from '#core/server/out.ts';
import { Ready, type Made } from '#core/server/ready.ts';
import type { Published } from '#core/server/release.ts';
import { Store } from '#core/server/store.ts';
import { Texts } from '#core/server/text.ts';
import { Words } from '#core/server/words.ts';
import { MAIN } from '#core/shared/model.ts';

const change = (store: Store, op: 'create' | 'update' | 'delete', record: string, set: Record<string, unknown> = {}) => store.apply({ id: crypto.randomUUID(), model: 'post', record, op, set, at: new Date().toISOString() }, 'owner');
/** The same library, read anew. */
const anew = (store: Store) => new Store(store.db);
const same = (store: Store) => {
  const fresh = anew(store);
  expect(store.list('post')).toEqual(fresh.list('post'));
  expect(store.revisions()).toEqual(fresh.revisions());
  expect(store.by('post', 'space', MAIN)).toEqual(store.list('post').filter(({ space }) => space === MAIN));
  for (const { title } of store.list('post')) expect(store.by('post', 'title', title)).toEqual(fresh.by('post', 'title', title));
  expect([...store.heads.all].sort()).toEqual([...fresh.heads.all].sort());
  for (const rev of [-1, 0, 1, 2, 5]) expect(store.heads.since(rev)).toEqual(fresh.heads.since(rev));
  for (const { id } of store.list('post')) expect(store.heads.of(id).toSorted()).toEqual(fresh.heads.of(id).toSorted());
};

test('records are what the database has after each change', () => {
  const store = new Store(openDatabase(':memory:'));
  for (const id of ['post-c', 'post-a', 'post-b']) change(store, 'create', id, { title: id });
  expect(store.list('post').map(({ id }) => id)).toEqual(['post-a', 'post-b', 'post-c']);
  same(store);
  const [posts, places] = [store.changed('post'), store.changed('place')];
  change(store, 'update', 'post-a', { title: 'A' });
  expect(store.changed('post')).not.toBe(posts);
  // It lies where it lay.
  expect(store.changed('place')).toBe(places);
  change(store, 'update', 'post-a', { order: 3 });
  expect(store.changed('place')).not.toBe(places);
  change(store, 'delete', 'post-c');
  same(store);
  expect(() => { (store.get('post', 'post-a') as { title: string }).title = 'Z'; }).toThrow();
});

test('those that say the same in a field are found, however often that changes, and the newest texts in their order', () => {
  const store = new Store(openDatabase(':memory:'));
  const texts = new Texts([]);
  const ids = Array.from({ length: 12 }, (_, n) => `post-${n}`);
  same(store);
  let seed = 7;
  const next = (below: number) => { seed = (seed * 48271) % 2147483647; return seed % below; };
  for (let n = 0; n < 400; n += 1) {
    const id = ids[next(ids.length)]!;
    if (!store.has('post', id)) change(store, 'create', id, { title: `Title ${next(3)}` });
    else if (next(12) === 0) { change(store, 'delete', id); if (next(2)) store.forget(id); }
    else if (next(2)) change(store, 'update', id, { title: `Title ${next(3)}` });
    else for (const body of next(2) ? [id] : [`${id}:zh`, id]) store.write(body, texts.difference(store.doc(body), texts.piece(`Rain ${n}`))!, 'owner');
    if (n % 20 === 0) same(store);
  }
  same(store);
  // Whoever goes through a list may change what is in it.
  const all = store.by('post', 'title', 'Title 1');
  const were = [...all];
  for (const post of all) change(store, 'update', post.id, { title: 'Title 2' });
  expect(all).toEqual(were);
  expect(store.by('post', 'title', 'Title 1')).toEqual([]);
  same(store);
});

test('what was undone is not held, and what another wrote is', () => {
  const store = new Store(openDatabase(':memory:'));
  change(store, 'create', 'post-a', { title: 'A' });
  expect(() => store.db.transaction(() => {
    change(store, 'update', 'post-a', { title: 'B' });
    change(store, 'create', 'post-b');
    store.write('post-a', new Texts([]).difference(store.doc('post-a'), new Texts([]).piece('Rain.'))!, 'owner');
    expect(store.get('post', 'post-a')!.title).toBe('B');
    throw new Error('no');
  })()).toThrow('no');
  expect(store.get('post', 'post-a')!.title).toBe('A');
  expect(store.has('post', 'post-b')).toBe(false);
  expect(store.revOf('post-a')).toBe(0);
  same(store);
  change(anew(store), 'update', 'post-a', { title: 'C' });
  expect(store.get('post', 'post-a')!.title).toBe('C');
});

test('what is out, where it lies and what leads to it is held as it would be read', () => {
  const store = new Store(openDatabase(':memory:'));
  const [origin, slugs, spaces] = ['http://ink', ['rain', 'snow', 'fog', 'hail'], ['default', 'space-b']];
  const ids = Array.from({ length: 6 }, (_, n) => `post-${n}`);
  const out = new Out(store.db, origin);
  let seed = 3;
  const next = (below: number) => { seed = (seed * 48271) % 2147483647; return seed % below; };
  const content = (id: string, slug: string) => ({ id, slug, release: 'r', updatedAt: '', texts: { en: { title: id, markdown: `See ${origin}/p/${ids[next(6)]}#there or ${origin}/p/${ids[next(6)]}` } } }) as unknown as Published;
  const all = (of: Out) => [
    spaces.map((space) => [...slugs, ...ids].map((name) => of.whose(name, space))),
    ids.map((id) => [of.get(id), of.leadingTo(id), spaces.map((space) => slugs.map((slug) => of.former(space, { id, slug })))]),
  ];
  for (let n = 0; n < 300; n += 1) {
    const id = ids[next(6)]!;
    if (next(5) === 0) out.drop(id);
    else if (next(4) === 0 && out.get(id)) out.change(id, content(id, out.get(id)!.slug));
    else out.put(spaces[next(2)]!, content(id, slugs[next(4)]!));
    expect(all(out)).toEqual(all(new Out(store.db, origin)));
  }
});

test('something worked out is kept until what it was made of changes, and only a few of them', () => {
  const kept = new Kept<number>(2);
  let made = 0;
  const ask = (key: string, turn = '1') => kept.of(key, turn, () => made += 1);
  expect([ask('a'), ask('a'), ask('a', '2'), ask('b'), ask('a', '2'), ask('c'), ask('a', '2'), ask('b')]).toEqual([1, 1, 2, 3, 2, 4, 2, 5]);
});

test('an answer is made once, until something in it is new or there is no room for it', async () => {
  let [moved, made] = [0, 0];
  const turns: Record<string, number> = { a: 0, b: 0 };
  const ready = new Ready(4000, () => moved, (whole) => Bun.gzipSync(whole));
  const ask = (path: string, make: () => Made, headers: Record<string, string> = {}) => {
    const request = new Request(`http://ink/${path}`, { headers });
    return ready.again(request) ?? ready.open(request, path, (of) => String((of ?? []).reduce((sum, one) => sum + turns[one]!, 0)), () => { made += 1; return make(); });
  };
  const one = (words = 'rain '.repeat(100)) => () => ({ body: words, headers: { 'Cache-Control': 'no-cache', 'X-Of': 'a' }, of: ['a'] });
  const first = ask('a', one());
  expect(await first.text()).toBe('rain '.repeat(100));
  expect(first.headers.get('x-of')).toBe('a');
  const mark = first.headers.get('etag')!;
  const packed = ask('a', one(), { 'accept-encoding': 'br, gzip' });
  expect(packed.headers.get('content-encoding')).toBe('gzip');
  expect(new TextDecoder().decode(Bun.gunzipSync(await packed.bytes()))).toBe('rain '.repeat(100));
  for (const known of [mark, `W/${mark}`, `"other", ${mark}`]) {
    const same = ask('a', one(), { 'if-none-match': known });
    expect([same.status, await same.text(), same.headers.get('etag')]).toEqual([304, '', mark]);
  }
  expect(ask('a', one(), { 'if-none-match': '"other"' }).status).toBe(200);
  expect(made).toBe(1);

  turns.b! += 1;
  ask('a', one());
  expect(made).toBe(1);
  turns.a! += 1;
  expect(await ask('a', one('snow')).text()).toBe('snow');
  expect(ask('a', one('snow'), { 'if-none-match': mark }).status).toBe(200);
  expect(made).toBe(2);
  // An address that leads elsewhere now is looked up again.
  moved += 1;
  expect(ready.again(new Request('http://ink/a'))).toBeNull();
  expect(await ask('a', one()).text()).toBe('snow');

  for (const path of ['b', 'c', 'd', 'e']) ask(path, one('x'.repeat(1000)));
  expect(made).toBe(6);
  ask('e', one());
  ask('a', one('snow'));
  expect(made).toBe(7);
  // What would take the room of all the others is made each time.
  for (const _ of [1, 2]) expect((await ask('large', one('x'.repeat(2000))).text()).length).toBe(2000);
  expect(made).toBe(9);
});

test('the words of texts are found, and what leads where, after each change', () => {
  const store = new Store(openDatabase(':memory:'));
  const texts = new Texts([]);
  const origin = 'http://ink';
  const read = () => new Words(store, texts, origin);
  const all = read();
  const say = (body: string, markdown: string) => {
    if (!store.has('post', body.split(':')[0]!)) change(store, 'create', body.split(':')[0]!, {});
    store.write(body, texts.difference(store.doc(body), texts.piece(markdown))!, 'owner');
  };
  const found = (word: string) => [...all.holding(word)].sort();
  say('post-a', 'Rain on the **ro**of. [There](http://ink/p/post-b)');
  say('post-a:zh', '屋顶上的雨。');
  say('post-b', 'Snow, 100% of it_');
  expect(found('roof')).toEqual(['post-a']);
  expect(found('雨')).toEqual(['post-a']);
  expect(found('0% of it_')).toEqual(['post-b']);
  const leads = (post: string, words = all) => { const { known, unread } = words.leadingTo(post); expect(unread).toEqual([]); return known; };
  expect(leads('post-b')).toEqual(['post-a']);
  say('post-a', 'Snow.');
  expect([found('roof'), found('snow'), leads('post-b')]).toEqual([[], ['post-a', 'post-b'], []]);
  change(store, 'delete', 'post-b');
  store.forget('post-b');
  expect(found('snow')).toEqual(['post-a']);
  say('post-a', '[Here](http://ink/p/post-c)');
  expect(leads('post-c')).toEqual(['post-a']);
  // The library has moved: the same address is one of somebody else's now.
  expect(leads('post-c', new Words(store, texts, 'http://else'))).toEqual([]);

  // One that nobody can make out does not keep the others from being found.
  change(store, 'create', 'post-odd');
  const odd = new Y.Doc();
  odd.getXmlFragment('default').insert(0, [new Y.XmlText('loose')]);
  store.write('post-odd', Y.encodeStateAsUpdate(odd), 'owner');
  say('post-d', 'Thunder.');
  expect(found('thunder')).toEqual(['post-d']);
});

test('several words are looked for in one go, and each is found where it is', () => {
  const store = new Store(openDatabase(':memory:'));
  const words = new Words(store, new Texts([]), 'https://write.example.com');
  // More than are asked for at a time.
  const all = Array.from({ length: 60 }, (_, n) => `word${String(n).padStart(2, '0')}`);
  for (const [n, id] of ['post-one', 'post-two', 'post-three'].entries()) {
    change(store, 'create', id, { title: id });
    const doc = new Y.Doc();
    const paragraph = new Y.XmlElement('paragraph');
    paragraph.insert(0, [new Y.XmlText(all.filter((_, at) => at % 3 === n || at === 7).join(' '))]);
    doc.getXmlFragment('default').push([paragraph]);
    store.write(id, Y.encodeStateAsUpdate(doc), 'owner');
  }
  words.holding('word00');
  let gone = 0;
  const real = store.db.query;
  store.db.query = ((sql: string) => { if (/FROM words WHERE/u.test(sql)) gone += 1; return real.call(store.db, sql); }) as never;
  const found = words.holdingEach([...all, 'nowhere']);
  store.db.query = real;
  expect(gone).toBe(2);
  expect(found.map((one) => [...one].sort())).toEqual([...all.map((_, at) => (at === 7 ? ['post-one', 'post-three', 'post-two'] : [['post-one', 'post-two', 'post-three'][at % 3]!])), []]);
  expect(words.holdingEach([])).toEqual([]);
});
