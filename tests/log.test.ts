import { expect, test } from 'bun:test';

const kept = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) } });
Reflect.deleteProperty(globalThis, 'document');
const { keepLog, logText, note, noteError } = await import('../src/client/log.ts');
const lines = () => logText().split('\n').map((line) => line.replace(/^\S+ \S+ /u, ''));

test('nothing is kept before it is known whether there is to be a log, and then all of it', () => {
  note('opened', '/');
  expect(logText()).toBe('');
  keepLog(true);
  expect(lines()).toEqual(['opened /']);
});

test('an error is its name and its place, without what it quotes', () => {
  noteError(Object.assign(new SyntaxError('Unexpected token \'D\', "Dear Ada, …" is not valid JSON'), { stack: 'SyntaxError: Unexpected token \'D\', "Dear Ada"\n    at read (/assets/main-1.js:2:345)' }));
  expect(lines().at(-1)).toBe('error SyntaxError Unexpected token …, … is not valid JSON | at read (/assets/main-1.js:2:345)');
  noteError('Dear Ada');
  expect(lines().at(-1)).toBe('error string');
});

test('only the latest stay', () => {
  for (let n = 0; n < 1000; n += 1) note('step', n);
  expect(lines()).toHaveLength(400);
  expect(lines().at(-1)).toBe('step 999');
});

test('where there is to be none, what was there goes', () => {
  keepLog(false);
  note('step');
  expect(logText()).toBe('');
});
