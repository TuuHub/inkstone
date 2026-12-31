// What the packages others have installed ask of an Inkstone, and what they read of its answers.
// A site keeps the one it was built with, whatever version the Inkstone behind it is by then.
//   bun run test:contracts
// The packages say here what they need, against an Inkstone that Pact plays. It is written down in
// `pacts`, and then a real one is held to it. An answer may have more in it, and never less.
// If a file in `pacts` changes, so does what those who have an older package can count on: only add to it.

import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { MatchersV3, PactV4 } from '@pact-foundation/pact';
import core from '@pact-foundation/pact-core';

import { inkstone as script, InkstoneError } from '../../packages/client/src/index.ts';
import { inkstone as site } from '../../packages/site/src/index.ts';
import { NEW_POST } from '../../packages/core/src/shared/model.ts';
import { Place } from '../fakes.ts';

const { boolean, eachLike, integer, iso8601DateTimeWithMillis: time, like, regex, string } = MatchersV3;

const KEPT = join(import.meta.dir, 'pacts');
const MADE = join(import.meta.dir, '../../build/pacts');
rmSync(MADE, { recursive: true, force: true });
mkdirSync(MADE, { recursive: true });
const pactOf = (consumer: string) => new PactV4({ consumer, provider: 'inkstone', dir: MADE, logLevel: 'error' });
/** The key is only known once there is an Inkstone, which puts its own in. */
const KEY = 'ink_example';
/** Exactly this is sent here, and to a real one what it has in its place. `fromProviderState` would take any text for it. */
const instead = (value: string, expression: string) => ({
  value, expression, 'pact:matcher:type': 'regex', regex: `^${value}$`, 'pact:generator:type': 'ProviderState', type: 'String',
}) as unknown as ReturnType<typeof regex>;
const keyed = { Authorization: instead(`Bearer ${KEY}`, 'Bearer ${key}') };

describe('a script', () => {
  const pact = pactOf('inkstone-client');
  /** One operation: what stands before it, what goes there and what comes back. */
  const asks = (given: string, name: string, input: object, status: number, answer: object, use: (ink: ReturnType<typeof script>) => Promise<unknown>) =>
    pact.addInteraction().given(given).uponReceiving(`${name}, where ${given}`)
      .withRequest('POST', `/v1/${name}`, (request) => { request.headers({ ...keyed, 'Idempotency-Key': regex(/^.{1,255}$/u, 'once') }).jsonBody(input); })
      .willRespondWith(status, (response) => { response.jsonBody(answer); })
      .executeTest(async ({ url }) => { await use(script({ url, key: KEY })); });
  const wrong = async (asked: Promise<unknown>) => { const error = await asked.catch((caught: unknown) => caught); expect(error).toBeInstanceOf(InkstoneError); return error as InkstoneError; };

  const post = { id: string('p1'), title: string('Rain'), slug: string('rain'), lang: string('en'), space: string('Inkstone'), kind: 'post', visibility: 'public', featured: boolean(false), tags: like([]), updated_at: time('2026-01-02T03:04:05.000Z') };

  test('sees which drafts there are', () => asks('there is a draft', 'list_posts', { status: 'draft' }, 200, { total: integer(1), posts: eachLike({ ...post, status: 'draft' }) }, async (ink) => {
    const { total, posts } = await ink.list_posts({ status: 'draft' });
    expect([total, posts[0]!.title]).toEqual([1, 'Rain']);
  }));

  test('writes a post, and hears what is still in its way', () => asks('a key may do everything', 'create_post', { title: 'Field notes', markdown: 'It rained.' }, 200, { ...post, status: 'draft', issues: eachLike({ level: regex(/^(?:stop|warn)$/u, 'warn'), message: string('No excerpt') }) }, async (ink) => {
    const { id, issues } = await ink.create_post({ title: 'Field notes', markdown: 'It rained.' });
    expect([id, issues[0]!.level]).toEqual(['p1', 'warn']);
  }));

  test('reads one, with the version it changes it from', () => asks('there is a draft', 'read_post', { post: 'rain' }, 200, { ...post, markdown: string('It rained.'), version: string('v1'), words: integer(2), issues: like([]) }, async (ink) => {
    const { markdown, version } = await ink.read_post({ post: 'rain' });
    expect([markdown, version]).toEqual(['It rained.', 'v1']);
  }));

  test('puts it out', () => asks('there is a draft', 'publish_post', { post: 'rain' }, 200, { published: true, release: string('r1') }, async (ink) => {
    expect((await ink.publish_post({ post: 'rain' })).published).toBe(true);
  }));

  test('is told when the owner has to say yes first', () => asks('a key has to ask before a draft goes out', 'publish_post', { post: 'rain' }, 202, { published: false, message: string('The owner has been asked.') }, async (ink) => {
    expect(await wrong(ink.publish_post({ post: 'rain' }))).toMatchObject({ code: 'waits', status: 202, message: 'The owner has been asked.' });
  }));

  for (const [title, given, name, input, status, code] of [
    ['that what it names is not there', 'a key may do everything', 'read_post', { post: 'nothing' }, 404, 'missing'],
    ['that something in it does not fit', 'there is a draft', 'set_post', { post: 'rain', stage: 'redy' }, 400, 'invalid'],
    ['that its key may not', 'a key may only read', 'create_post', { title: 'Field notes' }, 403, 'may'],
    ['that nobody knows its key', 'a key is not known', 'list_spaces', {}, 401, 'key'],
  ] as const) test(`is told ${title}`, () => asks(given, name, input, status, { error: code, message: string('No.') }, async (ink) => {
    const ask = ink[name] as (input: object) => Promise<unknown>;
    expect(await wrong(ask(input))).toMatchObject({ code, status, message: 'No.' });
  }));
});

describe('a site', () => {
  const pact = pactOf('inkstone-site');
  const asks = (given: string, path: string, query: Record<string, string>, status: number, answer: object | null, use: (ink: ReturnType<typeof site>) => Promise<unknown>) => {
    // What stands in an address may be known only once there is an Inkstone, as a key is.
    const where = path.startsWith('drafts/') ? instead(`/api/site/${path}`, '/api/site/drafts/${draft}') : `/api/site/${path}`;
    return pact.addInteraction().given(given).uponReceiving(`${path}${Object.keys(query).map((name) => `?${name}`).join('')}, where ${given}`)
      .withRequest('GET', where, (request) => { request.headers(keyed).query(query); })
      .willRespondWith(status, (response) => { if (answer) response.jsonBody(answer); })
      .executeTest(async ({ url }) => { await use(site({ url, key: KEY })); });
  };

  const text = { title: string('Rain'), excerpt: string(''), seo: { title: string('Rain'), description: string('It rained.'), image: string('https://example.com/rain.png') }, words: integer(2), url: regex(/^https?:\/\/.+/u, 'https://example.com/rain') };
  const whole = { ...text, html: regex(/^<p>.*$/u, '<p>It rained.</p>'), headings: eachLike({ id: string('roof'), level: integer(2), text: string('Roof') }), markdown: string('It rained.') };
  const post = {
    release: string('r1'), id: string('p1'), slug: 'rain', former: ['drizzle'], visibility: 'public', access: 'public', featured: boolean(false), noindex: boolean(false), canonical: string(''),
    tags: eachLike({ slug: string('weather'), name: string('Weather'), names: like({}), image: string('') }), authors: eachLike({ name: string('Wren'), url: string(''), avatar: string(''), bio: string('') }),
    shareImage: string(''), shareImageAlt: string(''), shareImageCaption: string(''), publishedAt: time('2026-01-02T03:04:05.000Z'), updatedAt: time('2026-01-02T03:04:05.000Z'), lang: 'en', fields: like({}),
  };

  test('lists what is out', () => asks('a post is out', 'posts', {}, 200, { posts: eachLike({ ...post, texts: { en: text } }) }, async (ink) => {
    expect(await ink.posts()).toMatchObject([{ slug: 'rain', former: ['drizzle'], title: 'Rain', tags: [{ slug: 'weather' }], authors: [{ name: 'Wren' }], date: '2026-01-02T03:04:05.000Z' }]);
  }));

  test('shows one, also by an address it had before', async () => {
    await asks('a post is out', 'posts/rain', {}, 200, { post: { ...post, texts: { en: whole } } }, async (ink) => {
      expect(await ink.post('rain')).toMatchObject({ slug: 'rain', html: expect.stringContaining('data-inkstone-release="r1"'), headings: [{ id: 'roof' }] });
    });
    await asks('a post is out by another address', 'posts/drizzle', {}, 200, { post: { ...post, texts: { en: whole } } }, async (ink) => {
      expect(await ink.post('drizzle')).toMatchObject({ slug: 'rain' });
    });
  });

  test('has it as Markdown for agents', () => asks('a post is out', 'posts/rain', { clean: '' }, 200, { post: { ...post, texts: { en: { ...whole, clean: string('It rained.') } } } }, async (ink) => {
    expect(await (await ink.markdown('rain')).text()).toContain('It rained.');
  }));

  test('shows all of one behind a paywall to whoever may read it', () => asks('a post is out behind a paywall', 'posts/rain', { paid: '' }, 200, { post: { ...post, access: 'paid', texts: { en: { ...whole, paid: { html: regex(/^.*In the cellar.*$/u, '<p>In the cellar.</p>'), headings: like([]), markdown: string('In the cellar.') } } } } }, async (ink) => {
    expect((await ink.post('rain', 'en', { paid: true }))!.html).toContain('In the cellar');
  }));

  test('shows a draft for as long as it is open', async () => {
    await asks('a draft is open', 'drafts/open', { paid: '' }, 200, { post: { ...post, former: undefined, texts: { en: whole } } }, async (ink) => {
      expect(await ink.draft('open')).toMatchObject({ title: 'Rain', noindex: true });
    });
    await asks('no draft is open', 'drafts/closed', { paid: '' }, 404, null, async (ink) => { expect(await ink.draft('closed')).toBeNull(); });
  });

  test('is told that there is no such post, or that nobody knows its key', async () => {
    await asks('a post is out', 'posts/nothing', {}, 404, null, async (ink) => { expect(await ink.post('nothing')).toBeNull(); });
    await asks('a key is not known', 'posts', {}, 401, null, async (ink) => { await expect(ink.posts()).rejects.toThrow('does not know this site key'); });
  });
});

describe('an Inkstone', () => {
  const NAMES = ['inkstone-client-inkstone', 'inkstone-site-inkstone'];
  /** What each of them asks for, all in all. */
  const ASKS = 9;
  /** Without which version of Pact it was made with. */
  const said = async (folder: string, name: string) => { const { metadata: _, ...rest } = await Bun.file(join(folder, `${name}.json`)).json() as Record<string, unknown>; return rest; };

  test.each(NAMES)('what is written down in %s is what the package asks for', async (name) => {
    // Of two that go by one name Pact keeps the last, and says nothing.
    expect((await said(MADE, name)).interactions).toHaveLength(ASKS);
    // Written by whoever changes it, and looked at by whoever reads the change.
    if (!process.env.CI) await Bun.write(join(KEPT, `${name}.json`), Bun.file(join(MADE, `${name}.json`)));
    expect(await said(KEPT, name)).toEqual(await said(MADE, name));
  });

  const TEXT = 'It rained.\n\n## Roof\n\nA drop.';
  const SCRIPT = 'Script';
  let at: Place;
  const letIn = (may: string) => at.up!.app.auth.addAgent(SCRIPT, may)! as { key: string };
  /** A post with everything a site may be told of it. While somebody else writes in it, a script does not get to put it out. */
  function draft(text = TEXT, by = 'owner') {
    const { app } = at.up!;
    app.store.set('settings', 'settings', { authors: [{ id: 'wren', name: 'Wren', url: '', avatar: '', bio: '' }] });
    app.store.add('tag', 'tag-weather', { slug: 'weather', name: 'Weather', image: '', imageBy: null });
    app.store.add('post', 'post-rain', { ...NEW_POST, title: 'Rain', slug: 'rain', authors: ['wren'], tags: ['tag-weather'] });
    app.store.write('post-rain', app.texts.difference(app.store.doc('post-rain'), app.texts.fromMarkdown(text))!, by);
  }
  async function out(text = TEXT) {
    const { app } = at.up!;
    draft(text);
    // It had another address before.
    for (const slug of ['drizzle', 'rain']) {
      app.store.set('post', 'post-rain', { slug });
      expect(await app.releases.publish('post-rain', 'owner')).toHaveProperty('release');
    }
    return { key: 'site' };
  }
  const withDraft = (may: string) => { draft(TEXT, SCRIPT); return { key: letIn(may).key }; };
  /** What an Inkstone is like before it is asked, and the keys and names that only it knows. */
  const STATES: Record<string, () => Record<string, string> | Promise<Record<string, string>>> = {
    'a key may do everything': () => ({ key: letIn('publish').key }),
    'a key may only read': () => ({ key: letIn('read').key }),
    'a key is not known': () => ({ key: 'ink_nobody' }),
    'a key has to ask before a draft goes out': () => withDraft('write'),
    'there is a draft': () => withDraft('publish'),
    'a post is out': () => out(),
    'a post is out by another address': () => out(),
    'a post is out behind a paywall': () => out(`${TEXT}\n\n<!--members-only-->\n\nIn the cellar.`),
    'a draft is open': () => { draft(); return { key: 'site', draft: new URL(at.up!.app.drafts.open('post-rain', 'en')!).pathname.split('/')[2]! }; },
    'no draft is open': () => ({ key: 'site', draft: 'closed' }),
  };

  // Each time another one, at the same address: what one was asked for is nothing to the next.
  const front = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: async (request) => {
    const { pathname, search } = new URL(request.url);
    if (pathname !== '/state') return fetch(`${at.origin}${pathname}${search}`, { method: request.method, headers: request.headers, body: request.body });
    const { state, action } = await request.json() as { state: string; action: string };
    at?.stop();
    if (action === 'teardown') return Response.json({});
    at = new Place();
    at.env = { SITE_TOKEN: 'site' };
    await at.start();
    return Response.json(await STATES[state]!());
  } });
  afterAll(() => { at?.stop(); void front.stop(true); });

  test.each(NAMES)('gives what is written down in %s', async (name) => {
    // Its own `Verifier` would send even what stays on this machine through the proxy a machine may have.
    await core.verifyPacts({ provider: 'inkstone', providerBaseUrl: front.url.origin, pactUrls: [join(KEPT, `${name}.json`)], providerStatesSetupUrl: `${front.url.origin}/state`, logLevel: 'error' });
  }, 60_000);
});
