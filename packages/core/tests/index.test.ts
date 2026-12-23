import { afterAll, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { inkstone as connect } from '../../client/src/index.ts';
import { inkstone } from '../src/index.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-core-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));
const port = Number(process.env.PORTS ?? 4801) + 390;
const origin = `http://localhost:${port}`;
const data = join(folder, 'deep/data');

test('a program writes, publishes and finds it all there the next time', async () => {
  const core = inkstone({ data, origin, port });
  const ink = connect({ url: core.origin, key: core.key('importer', 'publish') });
  await ink.create_post({ title: 'Field notes', slug: 'field-notes', markdown: 'It rained.' });
  expect((await ink.publish_post({ post: 'field-notes' })).published).toBe(true);
  core.close();
  await expect(fetch(`${origin}/health`)).rejects.toThrow();

  const again = inkstone({ data, origin, port });
  try {
    // The one that is closed was still looking for the page of the post, and has nothing to write it down in.
    await Bun.sleep(800);
    expect(existsSync(join(data, 'inkstone.db'))).toBe(true);
    const { posts } = await connect({ url: origin, key: again.key('importer', 'read') }).list_posts();
    expect(posts.map(({ title, status }) => [title, status])).toEqual([['Field notes', 'published']]);
    // The key from before was for a program that is no longer there.
    await expect(ink.list_posts()).rejects.toMatchObject({ code: 'key' });
    expect(() => again.key('owner', 'read')).toThrow('No key can be made for "owner"');
  } finally { again.close(); }
});

test('it has the pages it is given, and says so where it has none', async () => {
  const status = (path: string) => fetch(`${origin}${path}`).then((answer) => answer.status);
  const bare = inkstone({ data, origin, port });
  try {
    expect(await Promise.all(['/', '/login', '/app.js', '/health'].map(status))).toEqual([404, 404, 404, 200]);
    const ink = connect({ url: origin, key: bare.key('importer', 'publish') });
    await expect(ink.make_widget({ code: '<p>It rained.</p>', title: 'Rain' })).rejects.toThrow('There is no "make_widget" here');
  } finally { bare.close(); }

  writeFileSync(join(folder, 'index.html'), '<title>Mine</title>');
  const whole = inkstone({ data, origin, port, pages: folder });
  try {
    expect(await (await fetch(`${origin}/`)).text()).toContain('Mine');
    expect(whole.link()).toStartWith(`${origin}/login#`);
  } finally { whole.close(); }
});

test('its licence is that of Inkstone', () => {
  const read = (path: string) => readFileSync(join(import.meta.dir, path), 'utf8');
  expect(read('../LICENSE')).toBe(read('../../../LICENSE'));
});
