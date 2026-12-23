// What is held in memory is what lies in the database, whoever changed it and
// whatever was undone.

import { expect, test } from 'bun:test';
import * as Y from 'yjs';

import { openDatabase } from '#core/server/machine.ts';
import { Kept } from '#core/server/held.ts';
import { Ready, type Made } from '#core/server/ready.ts';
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
  expect(found('雨')).toEqual(['post-a:zh']);
  expect(found('0% of it_')).toEqual(['post-b']);
  expect(all.leadingTo('post-b')).toEqual(['post-a']);
  say('post-a', 'Snow.');
  expect([found('roof'), found('snow'), all.leadingTo('post-b')]).toEqual([[], ['post-a', 'post-b'], []]);
  change(store, 'delete', 'post-b');
  store.forget('post-b');
  expect(found('snow')).toEqual(['post-a']);
  say('post-a', '[Here](http://ink/p/post-c)');
  expect(all.leadingTo('post-c')).toEqual(['post-a']);
  // The library has moved: the same address is one of somebody else's now.
  expect(new Words(store, texts, 'http://else').leadingTo('post-c')).toEqual([]);

  // One that nobody can make out does not keep the others from being found.
  change(store, 'create', 'post-odd');
  const odd = new Y.Doc();
  odd.getXmlFragment('default').insert(0, [new Y.XmlText('loose')]);
  store.write('post-odd', Y.encodeStateAsUpdate(odd), 'owner');
  say('post-d', 'Thunder.');
  expect(found('thunder')).toEqual(['post-d']);
});
