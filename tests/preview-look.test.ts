// What a draft is shown on: the site's own page, one that is borrowed from it,
// or the built-in reader. Whoever set the site up can ask why it is the last.

import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import { MAIN } from '#core/shared/model.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const port = 4829;
const origin = `http://localhost:${port}`;

const asked: string[] = [];
let answer: () => Response = () => new Response(null, { status: 404 });
const site = Bun.serve({ port: 0, fetch(request) { asked.push(request.headers.get('user-agent') ?? ''); return answer(); } });
const html = (body: string, status = 200) => () => new Response(`<!doctype html><title>Rain</title><body>${body}`, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });

const { app, server } = start(readConfig({ PORT: String(port), ORIGIN: origin }, folder), { db: openDatabase(':memory:'), dist: folder });
// The watch over what went out would go on asking in the next file.
afterAll(() => { app.close(); void server.stop(true); void site.stop(true); });

let made = 0;
const apply = (op: 'create' | 'update', record: string, set: Record<string, unknown>, model: 'post' | 'space' = 'post') =>
  expect(app.store.apply({ id: `change-${made += 1}`, model, record, op, set, at: new Date().toISOString() }, 'owner')).not.toHaveProperty('refused');
/** A site with one post that is out, at an address nobody has looked at yet: a page is kept for a moment. */
async function publish(fields: Record<string, unknown> = {}): Promise<{ id: string; space: string }> {
  const [space, id] = [`space-${made}`, `post-${made}-rain`];
  apply('create', space, { name: `Site ${made}`, icon: '', kind: 'site', order: made, address: `${site.url.origin}/${space}/{slug}`, translation: '', ...fields }, 'space');
  apply('create', id, { title: 'Rain', slug: `rain-${made}`, lang: 'en', langs: [], space });
  app.store.write(id, app.texts.difference(app.store.doc(id), app.texts.piece('It rains.\n\nAnd it goes on.'))!, 'owner');
  expect(await app.releases.publish(id, 'owner')).toHaveProperty('release');
  return { id, space };
}
const shown = async (id: string) => (await fetch(app.drafts.open(id, 'en')!)).text();
beforeEach(() => { asked.length = 0; });

test('before a post is out there is nothing to borrow', async () => {
  expect(await app.drafts.look(MAIN)).toEqual({ by: 'reader', why: 'new' });
  expect(asked).toEqual([]);
});

test('a page of the site is borrowed', async () => {
  answer = html('<header>My site</header><article><p>It rains.</p><p>And it goes on.</p></article>');
  const { id, space } = await publish();
  expect(await app.drafts.look(space)).toMatchObject({ by: 'post', url: expect.stringContaining(site.url.origin) });
  expect(await shown(id)).toContain('<header>My site</header>');
  expect(new Set(asked)).toEqual(new Set(['inkstone']));
});

test.each([
  ['shut', 'keeps programs out', html('No', 403)],
  ['other', 'sends them something else', html('<p>Browsers only</p>')],
  ['other', 'makes its pages in the browser', html('<div id="root"></div>')],
] as const)('%s: a site that %s', async (why, _, page) => {
  answer = page;
  const { id, space } = await publish();
  expect(await app.drafts.look(space)).toEqual({ by: 'reader', why, url: expect.stringContaining(site.url.origin) });
  // The draft is there all the same.
  expect(await shown(id)).toContain('And it goes on.');
});

test('a site with a page for drafts needs no other', async () => {
  const { space } = await publish({ draft: `${site.url.origin}/draft/{key}/{lang}` });
  asked.length = 0;
  expect(await app.drafts.look(space)).toEqual({ by: 'site' });
  expect(asked).toEqual([]);
});
