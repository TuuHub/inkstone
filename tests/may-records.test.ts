// What two send of one post to the server, and what becomes of it where no
// merging of packages/merge/tests reaches: in the store itself.

import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import type { Tx } from '#core/shared/protocol.ts';

/** A library with one post, and what Ann and Ben each send of it, having seen it as it was made. */
async function after(made: Record<string, unknown>, ann: Record<string, unknown>, ben: Record<string, unknown>) {
  const folder = mkdtempSync(join(tmpdir(), 'records-'));
  writeFileSync(join(folder, 'index.html'), '<title></title>');
  const { app, server } = start(readConfig({ PORT: '0', ORIGIN: 'http://localhost:4790' }, folder), { db: openDatabase(':memory:'), dist: folder });
  let number = 0;
  const send = (op: Tx['op'], set: Record<string, unknown>, was?: Record<string, unknown>) =>
    expect(app.store.apply({ id: `change-${number += 1}`, model: 'post', record: 'post-one', op, set, was, at: new Date().toISOString() }, 'owner')).not.toHaveProperty('refused');
  send('create', { title: 'Soup', lang: 'en', ...made });
  const was = (set: Record<string, unknown>) => Object.fromEntries(Object.keys(set).map((key) => [key, made[key]]));
  send('update', ben, was(ben));
  send('update', ann, was(ann));
  const post = app.store.get('post', 'post-one') as unknown as Record<string, unknown>;
  const aside = app.store.list('remark').map(({ wish }) => wish?.words ?? '');
  await server.stop(true);
  rmSync(folder, { recursive: true, force: true });
  return { post, aside };
}

test('a title that two wrote on is both, and where both wrote one word anew the other is beside it', async () => {
  expect((await after({ title: 'Soup' }, { title: 'Good Soup' }, { title: 'Soup today' })).post.title).toBe('Good Soup today');
  const clash = await after({ title: 'Soup' }, { title: 'Broth' }, { title: 'Stew' });
  expect([clash.post.title, clash.aside]).toEqual(['Broth', ['Stew']]);
});

// Should be: Ben's words beside the post, as where both wrote one word anew.
// `brought` in store.ts takes mine when what both made is too long, and leaves
// `over` as it was.
test.failing('a title that both made longer than it may be loses the words of neither', async () => {
  const [was, ann, ben] = ['a'.repeat(400), 'b'.repeat(60), 'c'.repeat(60)];
  const { post, aside } = await after({ title: was }, { title: `${ann} ${was}` }, { title: `${was} ${ben}` });
  expect(JSON.stringify([post.title, aside])).toContain(ben);
});

// Should be: Ann's value stands, or is said somewhere. See
// packages/merge/tests/vanish.test.ts.
test.failing('a fact that one filled in while the other took it away is not lost', async () => {
  const fact = (value: string) => [{ name: 'Course', value }];
  const { post } = await after({ facts: fact('') }, { facts: fact('Physics') }, { facts: [] });
  expect(post.facts).toEqual(fact('Physics'));
});
