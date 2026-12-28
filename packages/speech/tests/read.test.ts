import { afterEach, expect, test } from 'bun:test';

import { isRead } from '../src/makers.ts';
import { offered, readAloud, readMp3, speak, SpeechError, type ReadOptions } from '../src/index.ts';
import { ADDRESS, AWAY, KEY, mood, REACH } from './maker.ts';

afterEach(() => mood.calm());

const TEXT = `The rain falls on the town.

It falls on [pause] the river too.
And on Gunn.

It does not ask.`;
const wish = { maker: 'gemini', model: 'gemini-3.8-flash-tts', voice: 'Kore', text: 'The rain falls.' } as const;
const wrong = (work: Promise<unknown>): Promise<SpeechError> => work.then(() => { throw new Error('It was read'); }, (error: unknown) => error as SpeechError);

test('a voice made for talking is held to the text', () => {
  expect(isRead('What is the capital of France?', 'What is the capital of France')).toBe(true);
  expect(isRead('What is the capital of France?', 'The capital of France is Paris, a city on the Seine that is known for its museums.')).toBe(false);
  expect(isRead('你好吗？[停顿] 今天下雨。', '你好吗？今天下雨。')).toBe(true);
});

test('a text becomes one MP3 that says when each paragraph is heard', async () => {
  const there: string[] = [];
  const { mp3, seconds, parts } = await readAloud(TEXT, { ...REACH, key: KEY, voice: 'Kore', style: 'Calm', says: [['Gunn', '冈恩']], onPart: ({ at, of }) => there.push(`${at + 1}/${of}`) });
  expect(parts.map(({ text }) => text)).toEqual(['The rain falls on the town.', 'It falls on [pause] the river too.\nAnd on Gunn.', 'It does not ask.']);
  expect(parts[0]!.from).toBe(0);
  expect(parts.every(({ from, to }, at) => to > from && (!at || from - parts[at - 1]!.to > 0.4))).toBe(true);
  expect(parts.at(-1)!.to).toBeCloseTo(seconds, 5);
  expect(readMp3(mp3)!.seconds).toBeCloseTo(seconds, 5);
  expect(there.toSorted()).toEqual(['1/3', '2/3', '3/3']);
  expect(mood.asked.map(({ body }) => body.text)).toContain('It falls on <long pause> the river too.\nAnd on 冈恩.');
  expect(mood.asked.every(({ body, key }) => body.voice === 'Kore' && body.style === 'Calm' && body.model === 'gemini-3.8-flash-tts' && key === KEY)).toBe(true);
});

test('each maker is asked in its own way', async () => {
  await readAloud(['One.', 'Two.'], { ...REACH, maker: 'openai', key: KEY, model: 'full', atOnce: 1 });
  expect(mood.asked.map(({ maker: who, body }) => [who, body.voice, body.model, body.text])).toEqual([['openai', 'marin', 'gpt-realtime-2.1', 'One.'], ['openai', 'marin', 'gpt-realtime-2.1', 'Two.']]);
  mood.asked.length = 0;
  await readAloud('One [laugh] and two.', { maker: 'custom', address: ADDRESS, model: 'kokoro', voice: 'af_heart' });
  expect(mood.asked).toMatchObject([{ maker: 'custom', key: null, body: { model: 'kokoro', voice: 'af_heart', input: 'One and two.' } }]);
});

test('no more than a few pieces are asked for at one time, and none after one that failed', async () => {
  mood.slow = 40;
  let [now, most] = [0, 0];
  const counting: ReadOptions = { ...REACH, key: KEY, atOnce: 2, mayAsk: () => true };
  const real = fetch;
  const ours = new URL(ADDRESS).origin;
  // Other tests in the same process may still be asking for something of their own.
  globalThis.fetch = Object.assign(async (...how: Parameters<typeof fetch>) => { if (!String(how[0]).startsWith(ours)) return await real(...how); now += 1; most = Math.max(most, now); try { return await real(...how); } finally { now -= 1; } }, real);
  try { await readAloud(['a', 'b', 'c', 'd', 'e'].map((one) => `${one}.`), counting); } finally { globalThis.fetch = real; }
  expect(most).toBe(2);
  mood.calm();
  mood.sour = { status: 400, body: { error: { message: 'No such voice' } } };
  expect(await wrong(readAloud(['a.', 'b.', 'c.', 'd.'], counting))).toMatchObject({ name: 'SpeechError', kind: 'other', said: 'No such voice' });
  await expect(readAloud('  ', counting)).rejects.toThrow('There is nothing to read');
});

test('what goes wrong has a name, and never the key in it', async () => {
  mood.sour = { status: 403, body: { error: { message: `The key ${KEY} is not known` } } };
  const refused = await wrong(speak(wish, KEY, REACH, { again: 0 }));
  expect([refused.kind, refused.again]).toEqual(['key', false]);
  expect(refused.message).not.toContain(KEY);
  mood.sour = { status: 429, body: { error: 'Slow down' } };
  expect(await wrong(speak(wish, KEY, REACH, { again: 1, wait: 1 }))).toMatchObject({ kind: 'busy', said: 'Slow down', again: true });
  mood.sour = null;
  mood.heard = 'Paris, of course, which is a lovely city on a river and well worth a visit in spring.';
  expect((await wrong(speak({ ...wish, maker: 'openai' }, KEY, REACH, { again: 0 }))).kind).toBe('strayed');
  expect((await wrong(speak({ ...wish, maker: 'openai' }, 'another', REACH, { again: 0 }))).kind).toBe('key');
  const custom = { ...wish, maker: 'custom', address: ADDRESS } as const;
  expect((await wrong(speak(custom, '', { mayAsk: () => false }, { again: 0 }))).kind).toBe('inside');
  // Sent on, the key would go somewhere nobody said.
  expect(await wrong(speak({ ...custom, address: AWAY }, KEY, {}, { again: 0 }))).toMatchObject({ kind: 'other', said: 'HTTP 307' });
  expect((await wrong(speak({ ...custom, address: 'http://localhost:1/v1' }, '', {}, { again: 0 }))).kind).toBe('unreachable');
});

test('it is tried again where that may help', async () => {
  mood.sour = { status: 500, body: {} };
  setTimeout(() => { mood.sour = null; }, 30);
  expect((await speak(wish, KEY, REACH, { wait: 100 })).seconds).toBeGreaterThan(0.5);
});

test('what a maker has', async () => {
  mood.offered = ['gemini-3.9-flash-tts'];
  expect(await offered('gemini', KEY, REACH)).toEqual(['gemini-3.9-flash-tts']);
  expect(await offered('openai', KEY, { openai: REACH.openai.replace('/realtime', '') })).toEqual(['gemini-3.9-flash-tts']);
  expect(await offered('gemini', 'another', REACH)).toBeNull();
  expect(await offered('custom', KEY, REACH)).toBeNull();
});
