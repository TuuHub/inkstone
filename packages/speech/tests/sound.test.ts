import { expect, test } from 'bun:test';

import { encodeMp3, joinMp3, readMp3, readWave, toMp3 } from '../src/sound.ts';
import { hum, RATE, wave } from './maker.ts';

test('a wave becomes MP3 of the same length, whatever kind of wave', async () => {
  const mono = (await toMp3(wave(hum(2))))!;
  expect(Math.abs(mono.seconds - 2)).toBeLessThan(0.1);
  expect(mono.mp3.length).toBeLessThan(20_000);
  const two = new Int16Array(hum(1, 44100).buffer);
  const stereo = Int16Array.from({ length: two.length * 2 }, (_, index) => two[index >> 1]!);
  expect(readWave(wave(new Uint8Array(stereo.buffer), 44100, 2))).toMatchObject({ rate: 44100 });
  expect(Math.abs((await toMp3(wave(hum(1, 8000), 8000)))!.seconds - 1)).toBeLessThan(0.1);
  expect(await toMp3(new TextEncoder().encode('{"error":"no"}'))).toBeNull();
});

test('pieces go behind one another, with a breath between and a table on top', async () => {
  const [a, b] = [await encodeMp3(hum(1), RATE), await encodeMp3(hum(2), RATE)];
  const cover = new Uint8Array([...new TextEncoder().encode('ID3'), 4, 0, 0, 0, 0, 0, 20, ...new Uint8Array(20)]);
  const whole = await joinMp3([new Uint8Array([...cover, ...a]), b]);
  expect(whole.times).toHaveLength(2);
  expect(whole.times[0]![0]).toBe(0);
  expect(whole.times[1]![0] - whole.times[0]![1]).toBeGreaterThan(0.4);
  expect(whole.seconds).toBeCloseTo(whole.times[1]![1], 5);
  const track = readMp3(whole.mp3)!;
  expect(track.seconds).toBeCloseTo(whole.seconds, 5);
  // Whole again, it has a table of its own and not the old one as sound.
  expect(readMp3((await joinMp3([whole.mp3])).mp3)!.seconds).toBeCloseTo(whole.seconds, 5);
});
