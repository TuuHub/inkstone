// Reading out: against makers that answer as the real ones do, but for nothing.

import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import * as sqlite from 'bun:sqlite';
import { join as path } from 'node:path';

import { Backups } from '../src/server/backup.ts';
import { kept } from '../src/server/speech/makers.ts';
import { encode, join, readTrack, readWave, soundFrom } from '../src/server/speech/sound.ts';
import { Texts } from '../src/server/text.ts';
import { goesOn, LINES, newestOf, NEW_CHOICE, partsOf, priceOf, pronounced, secondsOf, withCues, type Reading, type SpeechSettings } from '../src/shared/speech.ts';
import { Place, until } from './fakes.ts';

type Any = Record<string, any>;
const RATE = 24000;
/** A hum of so many seconds, as bare samples. */
const hum = (seconds: number, rate = RATE) => {
  const samples = Int16Array.from({ length: Math.round(seconds * rate) }, (_, at) => Math.round(9000 * Math.sin(at / rate * 2 * Math.PI * 220)));
  return new Uint8Array(samples.buffer);
};
const wave = (pcm: Uint8Array, rate = RATE, channels = 1) => {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(channels, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * channels * 2, 28); head.writeUInt16LE(channels * 2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
  return new Uint8Array(Buffer.concat([head, pcm]));
};

// --- Whoever reads -----------------------------------------------------------------

const KEY = 'a-key-that-nobody-may-see';
const asked: { maker: string; body: Any; key: string | null }[] = [];
let sour: { status: number; body: object } | null = null;
let slow = 0;
/** What the makers offer, and which of it they do not let anybody use. */
let offered: string[] | null = null;
let broken = '';
let lookups = 0;
let heard: string | null = null;
const maker = Bun.serve<{ key: string; model: string; style: string; format: Any }>({
  port: 0,
  async fetch(request, server) {
    const url = new URL(request.url);
    if (url.pathname === '/realtime') {
      const [, key = ''] = (request.headers.get('sec-websocket-protocol') ?? '').split(', openai-insecure-api-key.');
      if (key !== KEY) return new Response(null, { status: 401 });
      return server.upgrade(request, { headers: { 'Sec-WebSocket-Protocol': 'realtime' }, data: { key, model: url.searchParams.get('model')!, style: '', format: {} } }) ? undefined : new Response(null, { status: 400 });
    }
    if (request.method === 'GET') {
      lookups += 1;
      if (!offered || ![request.headers.get('x-goog-api-key'), request.headers.get('authorization')?.slice(7)].includes(KEY)) return new Response(null, { status: 403 });
      return Response.json(url.pathname === '/v1beta/models' ? { models: offered.map((id) => ({ name: `models/${id}` })) } : url.pathname === '/models' ? { data: offered.map((id) => ({ id })) } : {});
    }
    const body = await request.json() as Any;
    if (broken && body.model === broken) return Response.json({ error: { message: 'This model does not do that' } }, { status: 400 });
    if (slow) await Bun.sleep(slow);
    if (sour) return Response.json(sour.body, { status: sour.status });
    if (url.pathname === '/v1beta/interactions') {
      const { text, annotations } = body.input[0].content[0];
      asked.push({ maker: 'gemini', body: { text, style: annotations?.[0].style ?? '', voice: body.generation_config.speech_config[0].voice, model: body.model }, key: request.headers.get('x-goog-api-key') });
      return Response.json({ steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'audio', mime_type: 'audio/wav', data: Buffer.from(wave(hum(0.5 + text.length / 100))).toString('base64') }] }] });
    }
    if (url.pathname === '/v1/audio/speech') {
      asked.push({ maker: 'custom', body, key: request.headers.get('authorization') });
      return new Response(await encode(hum(1), RATE) as Uint8Array<ArrayBuffer>, { headers: { 'Content-Type': 'audio/mpeg' } });
    }
    return url.pathname === '/away/audio/speech' ? Response.redirect('/v1/audio/speech', 307) : new Response(null, { status: 404 });
  },
  websocket: {
    message(socket, message) {
      const event = JSON.parse(String(message)) as Any;
      if (event.type === 'session.update') { socket.data.style = event.session.instructions; socket.data.format = event.session.audio.output; return; }
      const said = event.response.input[0].content[0].text.split('\n\n').slice(1).join('\n\n');
      asked.push({ maker: 'openai', body: { text: said, style: socket.data.style, voice: socket.data.format.voice, model: socket.data.model }, key: socket.data.key });
      const sound = Buffer.from(hum(1));
      for (const at of [0, 1]) socket.send(JSON.stringify({ type: 'response.output_audio.delta', delta: sound.subarray(at * sound.length / 2, (at + 1) * sound.length / 2).toString('base64') }));
      socket.send(JSON.stringify({ type: 'response.output_audio_transcript.delta', delta: heard ?? said }));
      socket.send(JSON.stringify({ type: 'response.done', response: { status: 'completed' } }));
    },
  },
});
const there = `http://localhost:${maker.port}`;

const at = new Place();
at.env = { SPEECH_GEMINI_URL: there, SPEECH_OPENAI_URL: `${there.replace('http', 'ws')}/realtime`, SPEECH_INSIDE: `${there}/v1, ${there}/away` };
const ask = async <T = Any>(method: string, to: string, body?: unknown, cookie = at.cookie): Promise<{ status: number; data: T }> => {
  const answer = await fetch(`${at.origin}/api/${to}`, { method, headers: { origin: at.origin, cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: answer.status, data: await answer.json().catch(() => ({})) as T };
};
beforeAll(async () => { await at.start(); });
afterAll(() => { at.stop(); void maker.stop(true); });
afterEach(() => { offered = null; broken = ''; sour = null; heard = null; slow = 0; asked.length = 0; });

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

// --- Sound ----------------------------------------------------------------------------

test('a wave becomes MP3 of the same length, whatever kind of wave', async () => {
  const mono = (await soundFrom(wave(hum(2))))!;
  expect(Math.abs(mono.seconds - 2)).toBeLessThan(0.1);
  expect(mono.mp3.length).toBeLessThan(20_000);
  const two = new Int16Array(hum(1, 44100).buffer);
  const stereo = Int16Array.from({ length: two.length * 2 }, (_, index) => two[index >> 1]!);
  expect(readWave(wave(new Uint8Array(stereo.buffer), 44100, 2))).toMatchObject({ rate: 44100 });
  expect(Math.abs((await soundFrom(wave(hum(1, 8000), 8000)))!.seconds - 1)).toBeLessThan(0.1);
  expect(await soundFrom(new TextEncoder().encode('{"error":"no"}'))).toBeNull();
});

test('pieces go behind one another, with a breath between and a table on top', async () => {
  const [a, b] = [await encode(hum(1), RATE), await encode(hum(2), RATE)];
  const cover = new Uint8Array([...new TextEncoder().encode('ID3'), 4, 0, 0, 0, 0, 0, 20, ...new Uint8Array(20)]);
  const whole = await join([new Uint8Array([...cover, ...a]), b]);
  expect(whole.times).toHaveLength(2);
  expect(whole.times[0]![0]).toBe(0);
  expect(whole.times[1]![0] - whole.times[0]![1]).toBeGreaterThan(0.4);
  expect(whole.seconds).toBeCloseTo(whole.times[1]![1], 5);
  const track = readTrack(whole.mp3)!;
  expect(track.seconds).toBeCloseTo(whole.seconds, 5);
  // Whole again, it has a table of its own and not the old one as sound.
  expect(readTrack((await join([whole.mp3])).mp3)!.seconds).toBeCloseTo(whole.seconds, 5);
});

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

test('words that are said otherwise, and directions in any tongue', () => {
  expect(pronounced('Gunn and Gunnar in 重庆 at 80 后', [['Gunn', '冈恩'], ['重庆', '崇庆'], ['80 后', '八零后']])).toBe('冈恩 and Gunnar in 崇庆 at 八零后');
  expect(pronounced('C++ (a.b)', [['C++', 'see plus plus'], ['a.b', 'x']])).toBe('see plus plus (x)');
  expect(withCues('好。[停顿] 走 [Whisper] 吧 [1]', (cue) => `<${cue}>`)).toBe('好。<pause> 走 <whisper> 吧 [1]');
});

test('which stretch is still which after somebody has written on', () => {
  expect(goesOn(['a one', 'b two', 'c three'], ['new here', 'a one', 'c three', 'b two'])).toEqual([null, 0, 2, 1]);
  expect(goesOn(['The rain falls on the town', 'x'], ['The rain fell on the old town', 'x'])).toEqual([0, 1]);
});

test('a voice made for talking is held to the text', () => {
  expect(kept('What is the capital of France?', 'What is the capital of France')).toBe(true);
  expect(kept('What is the capital of France?', 'The capital of France is Paris, a city on the Seine that is known for its museums.')).toBe(false);
  expect(kept('你好吗？[停顿] 今天下雨。', '你好吗？今天下雨。')).toBe(true);
});

test('what it costs, before and after the new year', () => {
  const [before, after] = [Date.UTC(2026, 11, 31), Date.UTC(2027, 0, 1)];
  expect(priceOf('gemini', 'gemini-3.8-flash-tts', 60, before)).toBeCloseTo(0.0135, 6);
  expect(priceOf('gemini', 'gemini-3.8-flash-tts', 60, after)).toBeCloseTo(0.027, 6);
  expect(priceOf('custom', 'kokoro', 60)).toBeNull();
  expect(secondsOf('每一滴雨，都是一百万次没有错过。')).toBeGreaterThan(2);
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
  expect(asked).toEqual([{ maker: 'gemini', body: { text: 'Hello there', style: 'Calm.', voice: 'Kore', model: 'gemini-3.8-flash-tts' }, key: KEY }]);
  await ask('POST', 'speech/tries', { text: 'Hello there', voice: 'Kore', style: 'Calm.' });
  expect(asked).toHaveLength(1);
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
  expect(asked.map(({ body }) => body.text).sort()).toEqual(['One is here.', 'The rain', 'Three is here.', 'Two is here.']);
  expect(all).toMatchObject({ left: { parts: 0, cost: 0 }, trouble: null });
  expect(all.whole!.seconds).toBeGreaterThan(all.parts.reduce((sum, { seconds }) => sum + seconds, 0));

  asked.length = 0;
  await post(id, 'One is here.\n\nTwo is over there.\n\nThree is here.');
  const next = await look(id);
  expect(next.parts.map(({ stand }) => stand)).toEqual(['made', 'made', 'old', 'made']);
  expect(next.whole).toBeNull();
  await made(id);
  expect(asked.map(({ body }) => body.text)).toEqual(['Two is over there.']);

  // Another reading of one, though nothing about it is new.
  asked.length = 0;
  await made(id, { only: [1], again: true });
  expect(asked).toHaveLength(1);
});

test('the newest of a line, whatever else there is', () => {
  const [flash, lite] = LINES.gemini;
  const there = ['gemini-3.9-flash-tts', 'gemini-3.10-flash-tts', 'gemini-3.10-flash', 'gemini-4-flash-tts-preview', 'gemini-3.8-flash-lite-tts', 'gemini-2.5-pro-preview-tts'];
  expect(newestOf(flash!, there)).toEqual(['gemini-3.10-flash-tts', 'gemini-3.9-flash-tts']);
  expect(newestOf(lite!, there)).toEqual(['gemini-3.8-flash-lite-tts']);
  expect(newestOf(flash!, null)).toEqual(['gemini-3.8-flash-tts']);
  expect(newestOf(flash!, [])).toEqual(['gemini-3.8-flash-tts']);
  expect(newestOf(LINES.openai[1]!, ['gpt-realtime', 'gpt-realtime-2.1', 'gpt-realtime-3', 'gpt-realtime-3-mini', 'gpt-realtime-translate'])).toEqual(['gpt-realtime-3', 'gpt-realtime-2.1']);
});

test('a new model is taken by itself, and what was made stays', async () => {
  const id = await post('rain-new', 'Made before the new one.');
  await made(id);
  expect(asked.every(({ body }) => body.model === 'gemini-3.8-flash-tts')).toBe(true);

  // As if a day had gone by.
  const later = () => { (at.up!.db as never as sqlite.Database).query('UPDATE speech_models SET at = 0').run(); };
  offered = ['gemini-3.8-flash-tts', 'gemini-3.9-flash-tts', 'gemini-3.8-flash-lite-tts'];
  later();
  lookups = 0;
  // Reading alone asks for nothing new.
  await ask('POST', 'speech/tries', { text: 'Before anybody looked' });
  expect([lookups, asked.at(-1)!.body.model]).toEqual([0, 'gemini-3.8-flash-tts']);
  const { models, choice } = (await ask<SpeechSettings>('GET', 'speech')).data;
  expect(choice.models.gemini).toBe('flash');
  expect(models).toEqual({ lines: [{ id: 'flash', now: 'gemini-3.9-flash-tts' }, { id: 'flash-lite', now: 'gemini-3.8-flash-lite-tts' }], fixed: ['gemini-3.9-flash-tts', 'gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] });
  expect((await look(id)).left.parts).toBe(0);
  asked.length = 0;
  await post(id, 'Made before the new one.\n\nAnd after it.');
  await made(id);
  expect(asked.map(({ body }) => [body.text, body.model])).toEqual([['And after it.', 'gemini-3.9-flash-tts']]);
  // Nor does it afterwards.
  expect(lookups).toBe(1);

  // One that does not work leaves it to the one before, and is not asked again and again.
  broken = 'gemini-3.9-flash-tts';
  expect((await ask('POST', 'speech/tries', { text: 'It does not work' })).status).toBe(201);
  expect(asked.at(-1)!.body.model).toBe('gemini-3.8-flash-tts');
  expect((await ask<SpeechSettings>('GET', 'speech')).data.models.lines[0]!.now).toBe('gemini-3.8-flash-tts');
  // Held on to by name, it is that one or nothing.
  await ask('PATCH', 'speech', { models: { gemini: 'gemini-3.9-flash-tts' } });
  expect((await ask('POST', 'speech/tries', { text: 'Only this one' })).data.trouble).toEqual({ kind: 'other', said: 'This model does not do that' });
  await ask('PATCH', 'speech', { models: { gemini: 'flash' } });

  // One that is gone is found out, though nobody opened the settings.
  offered = ['gemini-4-flash-tts'];
  broken = 'gemini-3.8-flash-tts';
  later();
  lookups = 0;
  expect((await ask('POST', 'speech/tries', { text: 'The old one is gone' })).status).toBe(201);
  expect([lookups, asked.at(-1)!.body.model]).toEqual([1, 'gemini-4-flash-tts']);

  // A maker that does not answer changes nothing.
  offered = null;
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
  expect(asked.map(({ body }) => body)).toEqual(expect.arrayContaining([expect.objectContaining({ text: 'It is <long pause> two hundredths of a millimetre wide.', style: 'Warm.\nSlowly.', voice: 'Puck' })]));
  expect(asked).toHaveLength(2);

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
  expect(asked).toHaveLength(0);
  await ask('PATCH', 'speech', { limit: 5 });

  sour = { status: 400, body: { error: { message: `API key not valid: ${KEY}` } } };
  const { trouble } = await made(id);
  expect(trouble!.kind).toBe('key');
  expect(trouble!.said).not.toContain(KEY);
  sour = null;
  expect((await made(id)).trouble).toBeNull();
});

test('OpenAI reads over a line, and one that talks instead is not taken', async () => {
  await ask('PATCH', 'speech', { maker: 'openai' });
  await ask('PUT', 'speech/key/openai', { key: 'wrong' });
  expect((await ask('POST', 'speech/tries', { text: 'Who are you?' })).data).toEqual({ trouble: { kind: 'key' } });
  await ask('PUT', 'speech/key/openai', { key: KEY });
  expect((await ask('POST', 'speech/tries', { text: 'Who are [pause] you?', style: 'Low.' })).status).toBe(201);
  expect(asked[0]).toMatchObject({ maker: 'openai', key: KEY, body: { text: 'Who are [pause] you?', voice: 'marin', model: 'gpt-realtime-2.1-mini' } });
  expect(asked[0]!.body.style).toEndWith('How to read: Low.');
  offered = ['gpt-realtime-2.1', 'gpt-realtime-2.1-mini', 'gpt-realtime-2.5-mini', 'gpt-realtime-translate'];
  await ask('PUT', 'speech/key/openai', { key: KEY });
  expect((await ask('POST', 'speech/tries', { text: 'And now?' })).status).toBe(201);
  expect(asked[1]!.body.model).toBe('gpt-realtime-2.5-mini');
}, 20_000);

test('a service of one\'s own, inside only where that is allowed', async () => {
  expect((await ask('PATCH', 'speech', { address: 'http://127.0.0.1:9/v1' })).data).toEqual({ error: 'inside' });
  expect((await ask('PATCH', 'speech', { address: 'http://169.254.169.254/latest' })).data).toEqual({ error: 'inside' });
  expect((await ask('PATCH', 'speech', { address: `${there}/v10` })).data).toEqual({ error: 'inside' });
  await ask('PATCH', 'speech', { maker: 'custom', address: `${there}/v1/`, models: { custom: 'kokoro' }, voices: { custom: 'zf_xiaoxiao' } });
  await ask('PUT', 'speech/key/custom', { key: KEY });
  await ask('POST', 'speech/tries', { text: 'By myself [sigh]', style: 'Calm.' });
  expect(asked).toEqual([{ maker: 'custom', key: `Bearer ${KEY}`, body: { model: 'kokoro', voice: 'zf_xiaoxiao', input: 'By myself', instructions: 'Calm.', response_format: 'mp3' } }]);
  const { spent } = (await ask<SpeechSettings>('GET', 'speech')).data;
  expect(spent.seconds).toBeGreaterThan(0);

  // Sent on elsewhere, the key does not follow.
  await ask('PATCH', 'speech', { address: `${there}/away` });
  expect((await ask('POST', 'speech/tries', { text: 'Away' })).data.trouble.kind).toBe('other');
  expect(asked).toHaveLength(1);
  // And at another host it is not known.
  await ask('PATCH', 'speech', { address: '' });
  expect((await ask<SpeechSettings>('GET', 'speech')).data.keys.custom).toBe(false);
  await ask('PATCH', 'speech', { maker: 'gemini' });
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
  expect(asked).toHaveLength(0);
  expect(await call('publish', 'make_speech', { post: id })).toMatchObject({ left: { parts: 0 }, audio: expect.stringContaining('/media/') });
  expect((await call('publish', 'set_speech', { voice: 'Nobody' })).error).toContain('voice');
  expect(await call('publish', 'set_speech', { voice: 'Kore', pronunciation: [{ written: 'rain', spoken: 'rayn' }] })).toMatchObject({ voice: 'Kore', pronunciation: [{ written: 'rain', spoken: 'rayn' }] });
});
