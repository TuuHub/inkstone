// Reading out: against makers that answer as the real ones do, but for nothing.

import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import * as sqlite from 'bun:sqlite';
import { join as path } from 'node:path';

import { Speech } from '#core/server/speech/index.ts';
import { Backups } from '#core/server/backup.ts';
import { Texts } from '#core/server/text.ts';
import { NEW_CHOICE, partsOf, type Reading, type SpeechSettings } from '#core/shared/speech.ts';
import { ADDRESS, AWAY, KEY, mood, REACH } from '../packages/speech/tests/maker.ts';
import { Place, until } from './fakes.ts';

type Any = Record<string, any>;

const at = new Place();
at.env = { SPEECH_GEMINI_URL: REACH.gemini, SPEECH_OPENAI_URL: REACH.openai, SPEECH_INSIDE: `${ADDRESS}, ${AWAY}` };
const ask = async <T = Any>(method: string, to: string, body?: unknown, cookie = at.cookie): Promise<{ status: number; data: T }> => {
  const answer = await fetch(`${at.origin}/api/${to}`, { method, headers: { origin: at.origin, cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: answer.status, data: await answer.json().catch(() => ({})) as T };
};
beforeAll(async () => { await at.start(); });
afterAll(() => at.stop());
afterEach(() => mood.calm());

const texts = new Texts([]);
/** Puts a post there, or writes all of it anew. */
async function post(id: string, markdown: string, title = 'The rain'): Promise<string> {
  const { store } = at.up!.app;
  if (!store.get('post', id)) {
    store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'create', set: { title, slug: id, lang: 'en' }, at: new Date().toISOString() }, 'owner');
  }
  const doc = store.doc(id);
  const change = texts.difference(doc, texts.fromMarkdown(markdown, texts.read(doc)));
  if (change) store.write(id, change, 'owner');
  return id;
}
const look = (body: string) => ask<Reading>('GET', `speech/of/${body}`).then(({ data }) => data);
async function made(body: string, how: object = {}): Promise<Reading> {
  await ask('POST', `speech/of/${body}`, how);
  let now = await look(body);
  await until(() => { void look(body).then((next) => { now = next; }); return !at.up!.app.busy && !now.making && (now.trouble || !now.left.parts || 'only' in how); }, 'it to be read out');
  return look(body);
}

// --- Words ------------------------------------------------------------------------------

const MARKDOWN = `First **line**[^1] with \`code\` and [a link](https://example.com).

## A heading

- one
- two

| a | b |
| - | - |
| 1 | 2 |

\`\`\`js
let x;
\`\`\`

![what it shows](https://example.com/a.png "Its caption")

> Said by somebody

[^1]: A note.`;

test('what is said of a text, and what only when it is asked for', () => {
  const node = texts.piece(MARKDOWN);
  const says = (reads: object) => partsOf(node, 'Title 🎉', { ...NEW_CHOICE.reads, ...reads }).map(({ source }) => source);
  expect(says({})).toEqual(['Title', 'First line with code and a link.', 'A heading', 'one\ntwo', 'Said by somebody']);
  expect(says({ title: false, captions: true, notes: true, tables: true, code: true })).toEqual(['First line with code and a link.', 'A heading', 'one\ntwo', 'a, b\n1, 2', 'let x;', 'Its caption', 'Said by somebody', 'A note.']);
});

test('a long paragraph is read in pieces that end with a sentence', () => {
  const long = Array.from({ length: 120 }, (_, n) => `这是第${n}句话，说的是雨。`).join('');
  const parts = partsOf(texts.piece(long), '', NEW_CHOICE.reads);
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.map(({ source }) => source).join('')).toBe(long);
  expect(parts.every(({ source }) => source.length <= 1200 && source.endsWith('。'))).toBe(true);
});

// --- The whole way ------------------------------------------------------------------------

test('a key goes in and never comes out', async () => {
  expect((await ask('GET', 'speech')).data).toMatchObject({ ready: false, owner: true, keys: { gemini: false } });
  expect((await ask('POST', 'speech/tries', { text: 'Hello' })).data).toEqual({ trouble: { kind: 'missing' } });
  const { status, data } = await ask<SpeechSettings>('PUT', 'speech/key/gemini', { key: ` ${KEY} ` });
  expect([status, data.keys.gemini, data.ready]).toEqual([200, true, true]);
  expect(JSON.stringify(data)).not.toContain(KEY);
  expect((await ask('PUT', 'speech/key/gemini', { key: 'two words' })).status).toBe(400);

  // Whoever runs the site may choose a voice, but not whom to pay.
  const { cookie } = await at.invite({ may: 'publish' });
  expect((await ask('PUT', 'speech/key/gemini', { key: 'x' }, cookie)).status).toBe(403);
  expect((await ask('PATCH', 'speech', { maker: 'openai' }, cookie)).data).toEqual({ error: 'owner' });
  expect((await ask('PATCH', 'speech', { address: 'https://example.com' }, cookie)).status).toBe(403);
  expect((await ask('PATCH', 'speech', { voices: { gemini: 'Kore' } }, cookie)).data).toMatchObject({ owner: false, choice: { voices: { gemini: 'Kore', openai: 'marin' } } });
  expect((await ask('PATCH', 'speech', { limit: -1 })).data).toEqual({ error: 'limit' });
  await ask('PATCH', 'speech', { voices: { gemini: 'Achernar' } });

  // Nor is it in the copies that are put somewhere else.
  const copy = new Backups(at.up!.db as never, path(at.folder, 'backups')).run()!;
  expect(new sqlite.Database(copy, { readonly: true }).query('SELECT * FROM speech_keys').all()).toEqual([]);
  expect((await Bun.file(copy).bytes().then((bytes) => Buffer.from(bytes))).includes(KEY)).toBe(false);
  expect((await ask<SpeechSettings>('GET', 'speech')).data.keys.gemini).toBe(true);
});

test('a line is read out to hear how it sounds, and paid for once', async () => {
  const first = await ask('POST', 'speech/tries', { text: 'Hello there', voice: 'Kore', style: 'Calm.' });
  expect(first.status).toBe(201);
  expect(mood.asked).toEqual([{ maker: 'gemini', body: { text: 'Hello there', style: 'Calm.', voice: 'Kore', model: 'gemini-3.8-flash-tts' }, key: KEY }]);
  await ask('POST', 'speech/tries', { text: 'Hello there', voice: 'Kore', style: 'Calm.' });
  expect(mood.asked).toHaveLength(1);
  const { tries, spent } = (await ask<SpeechSettings>('GET', 'speech')).data;
  expect(tries).toHaveLength(1);
  expect(tries[0]).toMatchObject({ text: 'Hello there', voice: 'Kore', style: 'Calm.' });
  expect(spent.cost).toBeGreaterThan(0);
  const sound = await fetch(at.origin + tries[0]!.url);
  expect(sound.headers.get('content-type')).toBe('audio/mpeg');
});

test('only what was changed is made again', async () => {
  const id = await post('rain-one', 'One is here.\n\nTwo is here.\n\nThree is here.');
  expect(await look(id)).toMatchObject({ left: { parts: 4 }, whole: null, readers: null });
  const all = await made(id);
  expect(mood.asked.map(({ body }) => body.text).sort()).toEqual(['One is here.', 'The rain', 'Three is here.', 'Two is here.']);
  expect(all).toMatchObject({ left: { parts: 0, cost: 0 }, trouble: null });
  expect(all.whole!.seconds).toBeGreaterThan(all.parts.reduce((sum, { seconds }) => sum + seconds, 0));

  mood.asked.length = 0;
  await post(id, 'One is here.\n\nTwo is over there.\n\nThree is here.');
  const next = await look(id);
  expect(next.parts.map(({ stand }) => stand)).toEqual(['made', 'made', 'old', 'made']);
  expect(next.whole).toBeNull();
  await made(id);
  expect(mood.asked.map(({ body }) => body.text)).toEqual(['Two is over there.']);

  // Another reading of one, though nothing about it is new.
  mood.asked.length = 0;
  await made(id, { only: [1], again: true });
  expect(mood.asked).toHaveLength(1);
});

test('a new model is taken by itself, and what was made stays', async () => {
  const id = await post('rain-new', 'Made before the new one.');
  await made(id);
  expect(mood.asked.every(({ body }) => body.model === 'gemini-3.8-flash-tts')).toBe(true);

  // As if a day had gone by.
  const later = () => { (at.up!.db as never as sqlite.Database).query('UPDATE speech_models SET at = 0').run(); };
  mood.offered = ['gemini-3.8-flash-tts', 'gemini-3.9-flash-tts', 'gemini-3.8-flash-lite-tts'];
  later();
  mood.lookups = 0;
  // Reading alone asks for nothing new.
  await ask('POST', 'speech/tries', { text: 'Before anybody looked' });
  expect([mood.lookups, mood.asked.at(-1)!.body.model]).toEqual([0, 'gemini-3.8-flash-tts']);
  const { models, choice } = (await ask<SpeechSettings>('GET', 'speech')).data;
  expect(choice.models.gemini).toBe('flash');
  expect(models).toEqual({ lines: [{ id: 'flash', now: 'gemini-3.9-flash-tts' }, { id: 'flash-lite', now: 'gemini-3.8-flash-lite-tts' }], fixed: ['gemini-3.9-flash-tts', 'gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] });
  expect((await look(id)).left.parts).toBe(0);
  mood.asked.length = 0;
  await post(id, 'Made before the new one.\n\nAnd after it.');
  await made(id);
  expect(mood.asked.map(({ body }) => [body.text, body.model])).toEqual([['And after it.', 'gemini-3.9-flash-tts']]);
  // Nor does it afterwards.
  expect(mood.lookups).toBe(1);

  // One that does not work leaves it to the one before, and is not asked again and again.
  mood.broken = 'gemini-3.9-flash-tts';
  expect((await ask('POST', 'speech/tries', { text: 'It does not work' })).status).toBe(201);
  expect(mood.asked.at(-1)!.body.model).toBe('gemini-3.8-flash-tts');
  expect((await ask<SpeechSettings>('GET', 'speech')).data.models.lines[0]!.now).toBe('gemini-3.8-flash-tts');
  // Known to whoever comes after this one too: at the edge that is often.
  const { store, texts, files, config } = at.up!.app;
  expect(new Speech(store.db, store, texts, files, config).models.lines[0]!.now).toBe('gemini-3.8-flash-tts');
  // Held on to by name, it is that one or nothing.
  await ask('PATCH', 'speech', { models: { gemini: 'gemini-3.9-flash-tts' } });
  expect((await ask('POST', 'speech/tries', { text: 'Only this one' })).data.trouble).toEqual({ kind: 'other', said: 'This model does not do that' });
  await ask('PATCH', 'speech', { models: { gemini: 'flash' } });

  // One that is gone is found out, though nobody opened the settings.
  mood.offered = ['gemini-4-flash-tts'];
  mood.broken = 'gemini-3.8-flash-tts';
  later();
  mood.lookups = 0;
  expect((await ask('POST', 'speech/tries', { text: 'The old one is gone' })).status).toBe(201);
  expect([mood.lookups, mood.asked.at(-1)!.body.model]).toEqual([1, 'gemini-4-flash-tts']);

  // A maker that does not answer changes nothing.
  mood.offered = null;
  later();
  expect((await ask<SpeechSettings>('GET', 'speech')).data.models.lines[0]!.now).toBe('gemini-4-flash-tts');
});

test('what is said by hand goes along with the text', async () => {
  const id = await post('rain-two', 'It is 0.02 mm wide.\n\nThe end.');
  const change = (part: object) => ask<Reading>('PATCH', `speech/of/${id}`, { part });
  await change({ at: 1, source: 'It is 0.02 mm wide.', own: 'It is [pause] two hundredths of a millimetre wide.', style: 'Slowly.' });
  await change({ at: 2, source: 'The end.', skip: true });
  await ask('PATCH', `speech/of/${id}`, { voice: 'Puck', style: 'Warm.' });
  await made(id);
  expect(mood.asked.map(({ body }) => body)).toEqual(expect.arrayContaining([expect.objectContaining({ text: 'It is <long pause> two hundredths of a millimetre wide.', style: 'Warm.\nSlowly.', voice: 'Puck' })]));
  expect(mood.asked).toHaveLength(2);

  // Another end of the sentence reaches what is said too.
  await post(id, 'A new one first.\n\nIt is 0.02 mm wide and falls.\n\nThe end.');
  const now = await look(id);
  expect(now.parts[2]).toMatchObject({ own: 'It is [pause] two hundredths of a millimetre wide and falls.', style: 'Slowly.', behind: false });
  expect(now.parts[3]).toMatchObject({ skip: true });
  // Where both wrote the same words, what was made by hand stays, and says so.
  await post(id, 'A new one first.\n\nIt is 0.5 cm wide and falls.\n\nThe end.');
  expect((await look(id)).parts[2]).toMatchObject({ own: 'It is [pause] two hundredths of a millimetre wide and falls.', behind: true });
  // Cut out and put back, it still knows.
  await post(id, 'A new one first.');
  await look(id);
  await post(id, 'A new one first.\n\nThe end.');
  expect((await look(id)).parts[2]).toMatchObject({ source: 'The end.', skip: true });

  expect((await change({ at: 1, source: 'Never written.', own: 'x' })).status).toBe(409);
  expect((await ask('PATCH', `speech/of/${id}`, { voice: 'Nobody' })).data).toEqual({ error: 'voice' });
});

test('the limit of the month, and what else can go wrong', async () => {
  const id = await post('rain-three', 'Something that nobody has heard yet.');
  const { spent } = (await ask<SpeechSettings>('GET', 'speech')).data;
  await ask('PATCH', 'speech', { limit: spent.cost });
  expect((await made(id)).trouble).toEqual({ kind: 'limit' });
  expect(mood.asked).toHaveLength(0);
  await ask('PATCH', 'speech', { limit: 5 });

  mood.sour = { status: 400, body: { error: { message: `API key not valid: ${KEY}` } } };
  const { trouble } = await made(id);
  expect(trouble!.kind).toBe('key');
  expect(trouble!.said).not.toContain(KEY);
  mood.sour = null;
  expect((await made(id)).trouble).toBeNull();
});

test('where there is no room for it, nobody is paid to read it', async () => {
  const id = await post('rain-full', 'Something that there is no room for.');
  const { spent } = (await ask<SpeechSettings>('GET', 'speech')).data;
  const { ground } = at.up!.app.files as unknown as { ground: { most?: number } };
  ground.most = 1;
  expect((await made(id)).trouble).toEqual({ kind: 'full' });
  expect(mood.asked).toHaveLength(0);
  expect((await ask<SpeechSettings>('GET', 'speech')).data.spent).toEqual(spent);
  delete ground.most;
  expect((await made(id)).trouble).toBeNull();
});

test('what there is no room for once it is put together is not paid for, and what could not be is put together later', async () => {
  const id = await post('rain-whole', 'One stretch of it.\n\nAnd another one.');
  const { files } = at.up!.app;
  const { ground } = files as unknown as { ground: { most?: number } };
  const lies = () => (files.all() as { size: number }[]).reduce((sum, { size }) => sum + size, 0);
  const { left } = await look(id);
  // For its stretches, and not for all of it as well.
  ground.most = lies() + left.seconds * 30_000;
  expect((await made(id)).trouble).toEqual({ kind: 'full' });
  expect(mood.asked).toHaveLength(0);
  // Something else took the room meanwhile.
  delete ground.most;
  const keeps = files.keepOwn.bind(files);
  let kept = 0;
  files.keepOwn = async (...given: unknown[]) => { const url = await keeps(...given); if (++kept === left.parts) ground.most = lies(); return url; };
  const late = await made(id);
  expect([late.left.parts, late.whole, late.trouble]).toEqual([0, null, { kind: 'full' }]);
  files.keepOwn = keeps;
  delete ground.most;
  const asked = mood.asked.length;
  await ask('POST', `speech/of/${id}`, {});
  await until(() => !at.up!.app.busy, 'it to be put together');
  const now = await look(id);
  expect([Boolean(now.whole), now.trouble, mood.asked.length]).toEqual([true, null, asked]);
});

test('nothing else takes the room of what is being read, and what went wrong since is not forgotten by what was begun before', async () => {
  const id = await post('rain-held', 'Something that takes a while to read.');
  type Inside = { speak(...given: unknown[]): Promise<unknown>; fail(body: string, trouble: object): void; gather(post: object, lang: string): Promise<void>; db: { query(sql: string): { run(): void } } };
  const { files, speech } = at.up!.app as unknown as { files: { all(): { size: number }[]; hasRoom(size: number): boolean; open(name: string): Promise<unknown>; ground: { most?: number; put(name: string, coming: { size: number }, type: string): Promise<void> }; onTheWay: number }; speech: Inside };
  const { left } = await look(id);
  const room = left.seconds * 50_000;
  files.ground.most = files.all().reduce((sum, { size }) => sum + size, 0) + room;
  const { speak } = speech;
  const { open } = files;
  const had: boolean[] = [];
  try {
    const { put } = files.ground;
    let [held, most, large] = [0, 0, 0];
    files.ground.put = async (...given) => { most = Math.max(most, files.onTheWay); large = Math.max(large, given[1].size); return put.apply(files.ground, given); };
    speech.speak = (...given) => { held = files.onTheWay; had.push(files.hasRoom(room)); return speak.apply(speech, given); };
    files.open = async (name) => { speech.fail(id, { kind: 'full' }); return open.call(files, name); };
    const now = await made(id);
    expect([had, Boolean(now.whole), now.trouble]).toEqual([[false], true, { kind: 'full' }]);
    // While it is laid down it is on its way once, and not twice.
    expect(most).toBeLessThanOrEqual(Math.max(held, large));
    // What went wrong with another text says nothing of this one.
    const other = await post('rain-beside', 'Something else that is read.');
    delete files.ground.most;
    files.open = open;
    await made(other);
    // There was no room to put it together, and now there is.
    speech.db.query('DELETE FROM speech_wholes').run();
    speech.fail(other, { kind: 'full' });
    files.open = async (name) => { speech.fail(id, { kind: 'full' }); return open.call(files, name); };
    const there = at.up!.app.store.get('post', other)!;
    await speech.gather(there, there.lang);
    const then = await look(other);
    expect([Boolean(then.whole), then.trouble]).toEqual([true, null]);
  } finally { speech.speak = speak; files.open = open; delete files.ground.most; delete (files.ground as { put?: unknown }).put; }
});

test('OpenAI reads over a line, and one that talks instead is not taken', async () => {
  await ask('PATCH', 'speech', { maker: 'openai' });
  await ask('PUT', 'speech/key/openai', { key: 'wrong' });
  expect((await ask('POST', 'speech/tries', { text: 'Who are you?' })).data).toEqual({ trouble: { kind: 'key' } });
  await ask('PUT', 'speech/key/openai', { key: KEY });
  expect((await ask('POST', 'speech/tries', { text: 'Who are [pause] you?', style: 'Low.' })).status).toBe(201);
  expect(mood.asked[0]).toMatchObject({ maker: 'openai', key: KEY, body: { text: 'Who are [pause] you?', voice: 'marin', model: 'gpt-realtime-2.1-mini' } });
  expect(mood.asked[0]!.body.style).toEndWith('How to read: Low.');
  mood.offered = ['gpt-realtime-2.1', 'gpt-realtime-2.1-mini', 'gpt-realtime-2.5-mini', 'gpt-realtime-translate'];
  await ask('PUT', 'speech/key/openai', { key: KEY });
  expect((await ask('POST', 'speech/tries', { text: 'And now?' })).status).toBe(201);
  expect(mood.asked[1]!.body.model).toBe('gpt-realtime-2.5-mini');
}, 20_000);

test('a service of one\'s own, inside only where that is allowed', async () => {
  expect((await ask('PATCH', 'speech', { address: 'http://127.0.0.1:9/v1' })).data).toEqual({ error: 'inside' });
  expect((await ask('PATCH', 'speech', { address: 'http://169.254.169.254/latest' })).data).toEqual({ error: 'inside' });
  expect((await ask('PATCH', 'speech', { address: `${ADDRESS}0` })).data).toEqual({ error: 'inside' });
  await ask('PATCH', 'speech', { maker: 'custom', address: `${ADDRESS}/`, models: { custom: 'kokoro' }, voices: { custom: 'zf_xiaoxiao' } });
  await ask('PUT', 'speech/key/custom', { key: KEY });
  await ask('POST', 'speech/tries', { text: 'By myself [sigh]', style: 'Calm.' });
  expect(mood.asked).toEqual([{ maker: 'custom', key: `Bearer ${KEY}`, body: { model: 'kokoro', voice: 'zf_xiaoxiao', input: 'By myself', instructions: 'Calm.', response_format: 'mp3' } }]);
  const { spent } = (await ask<SpeechSettings>('GET', 'speech')).data;
  expect(spent.seconds).toBeGreaterThan(0);

  // Sent on elsewhere, the key does not follow.
  await ask('PATCH', 'speech', { address: AWAY });
  expect((await ask('POST', 'speech/tries', { text: 'Away' })).data.trouble.kind).toBe('other');
  expect(mood.asked).toHaveLength(1);
  // And at another host it is not known.
  await ask('PATCH', 'speech', { address: '' });
  expect((await ask<SpeechSettings>('GET', 'speech')).data.keys.custom).toBe(false);
  await ask('PATCH', 'speech', { maker: 'gemini' });
});

test('what is chosen while an address is looked up is not undone by it', async () => {
  const { openDatabase } = await import('#core/server/machine.ts');
  let answer = (_: boolean) => {};
  const speech = new Speech(openDatabase(':memory:'), {} as never, {} as never, {} as never, { speech: { mayAsk: () => new Promise<boolean>((done) => { answer = done; }) } } as never);
  const looked = speech.choose({ address: 'https://one.example/v1' }, true);
  expect(await speech.choose({ style: 'slow' }, true)).toBeNull();
  answer(true);
  expect(await looked).toBeNull();
  expect(speech.choice).toMatchObject({ address: 'https://one.example/v1', style: 'slow' });
});

test('readers get it with the text, and never one of other words', async () => {
  const id = await post('rain-four', 'Read me out.\n\nAnd me.');
  const out = () => at.up!.app.releases.publishedAs(id) as Any;
  await ask('POST', `posts/${id}/publish`, {});
  expect(out().texts.en.audio).toBeUndefined();
  expect((await look(id)).readers).toBe('none');
  await made(id);
  expect((await look(id)).readers).toBe('other');
  expect((await ask('POST', `speech/out/${id}`)).data).toEqual({ ok: true });
  expect((await look(id)).readers).toBe('same');

  const { audio, html, blocks } = out().texts.en;
  expect(audio.parts.map(({ begins }: Any) => begins)).toEqual(['Therain', 'Readmeout.', 'Andme.']);
  expect(html).toStartWith('<figure class="ink-speech"');
  expect(html.slice(...blocks[0].at)).toContain('AI narration');
  const page = await (await fetch(`${at.origin}/read/${id}`)).text();
  expect(page).toContain(`<audio controls preload="none" src="${audio.url}"`);
  // Said before `src`, or Cloudflare puts its own loader there, which the page does not let run.
  expect(page).toMatch(/<script data-cfasync="false" src="[^"]*\/speech\.js"/u);
  const { shelf } = { shelf: at.up!.app.releases.shelf as Any };
  expect(shelf.give(out(), { draws: new Set(['speech']) }).texts.en.html).not.toContain('ink-speech');
  expect(shelf.give(out(), { draws: new Set(), plain: true }).texts.en.html).toStartWith(`<p><a href="${audio.url}">`);
  expect(shelf.whole(out().texts.en).parts.map(({ html }: Any) => html.slice(0, 10))).toEqual(['<figure cl', '<p>Read me', '<p>And me.']);

  // Written on, the old reading does not go out with the new words.
  await post(id, 'Read me out loud.\n\nAnd me.');
  expect((await look(id)).readers).toBeNull();
  await ask('POST', `posts/${id}/publish`, {});
  expect(out().texts.en.audio).toBeUndefined();
  expect(out().texts.en.html).not.toContain('ink-speech');

  // Unless it is made by itself, once the text is out.
  await ask('PATCH', 'speech', { auto: true, player: 'site' });
  await post(id, 'Read me out very loud.\n\nAnd me.');
  await ask('POST', `posts/${id}/publish`, {});
  await until(() => out().texts.en.audio, 'the reading to follow');
  expect(out().texts.en.html).not.toContain('ink-speech');
  await ask('PATCH', 'speech', { auto: false, player: 'start' });
});

test('an agent can do the same, but for the key and whom to ask', async () => {
  const id = await post('rain-five', 'An agent reads.');
  const call = async (may: string, name: string, args: object) => {
    const { data } = await ask('POST', 'agents', { name: `a${Math.random().toString(36).slice(2, 9)}`, may });
    const answer = await fetch(`${at.origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${data.key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
    const { result, error } = await answer.json() as Any;
    return error ? { error: error.message } : result.isError ? { error: result.content[0].text } : JSON.parse(result.content[0].text);
  };
  const setup = await call('read', 'read_speech', {});
  expect(setup).toMatchObject({ service: 'gemini', voice: 'Achernar' });
  expect(JSON.stringify(setup)).not.toContain(KEY);
  expect((await call('read', 'read_speech', { post: id })).left.parts).toBe(1);
  expect(await call('write', 'edit_speech', { post: id, parts: [{ part: 1, text: 'An agent reads.', spoken: 'An agent [pause] reads.' }] })).toMatchObject({ parts: [{}, { spoken: 'An agent [pause] reads.' }] });
  expect((await call('write', 'make_speech', { post: id })).error).toBeString();
  expect(mood.asked).toHaveLength(0);
  expect(await call('publish', 'make_speech', { post: id })).toMatchObject({ left: { parts: 0 }, audio: expect.stringContaining('/media/') });
  expect((await call('publish', 'set_speech', { voice: 'Nobody' })).error).toContain('voice');
  expect(await call('publish', 'set_speech', { voice: 'Kore', pronunciation: [{ written: 'rain', spoken: 'rayn' }] })).toMatchObject({ voice: 'Kore', pronunciation: [{ written: 'rain', spoken: 'rayn' }] });
});
