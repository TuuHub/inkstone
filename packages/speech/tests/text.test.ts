import { expect, test } from 'bun:test';

import { pronounced, secondsOf, splitText, withCues } from '../src/text.ts';
import { LINES, newestOf, priceOf } from '../src/voices.ts';

test('words that are said otherwise, and directions in any tongue', () => {
  expect(pronounced('Gunn and Gunnar in 重庆 at 80 后', [['Gunn', '冈恩'], ['重庆', '崇庆'], ['80 后', '八零后']])).toBe('冈恩 and Gunnar in 崇庆 at 八零后');
  expect(pronounced('C++ (a.b)', [['C++', 'see plus plus'], ['a.b', 'x']])).toBe('see plus plus (x)');
  expect(withCues('好。[停顿] 走 [Whisper] 吧 [1]', (cue) => `<${cue}>`)).toBe('好。<pause> 走 <whisper> 吧 [1]');
});

test('what it costs, before and after the new year', () => {
  const [before, after] = [Date.UTC(2026, 11, 31), Date.UTC(2027, 0, 1)];
  expect(priceOf('gemini', 'gemini-3.8-flash-tts', 60, before)).toBeCloseTo(0.0135, 6);
  expect(priceOf('gemini', 'gemini-3.8-flash-tts', 60, after)).toBeCloseTo(0.027, 6);
  expect(priceOf('custom', 'kokoro', 60)).toBeNull();
  expect(secondsOf('每一滴雨，都是一百万次没有错过。')).toBeGreaterThan(2);
});

test('a long paragraph falls into pieces that end with a sentence', () => {
  const long = Array.from({ length: 120 }, (_, n) => `这是第${n}句话，说的是雨。`).join('');
  const pieces = splitText(long);
  expect(pieces.length).toBeGreaterThan(1);
  expect(pieces.join('')).toBe(long);
  expect(pieces.every((piece) => piece.length <= 1200 && piece.endsWith('。'))).toBe(true);
  expect(splitText('One is here. Two is there. Three.', 15)).toEqual(['One is here.', 'Two is there.', 'Three.']);
  expect(splitText('Short.')).toEqual(['Short.']);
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
