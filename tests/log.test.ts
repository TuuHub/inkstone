import { expect, test } from 'bun:test';

const kept = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) } });
Reflect.deleteProperty(globalThis, 'document');
const { keepLog, logText, note, noteError, shorter, warn } = await import('../src/client/log.ts');
const lines = () => logText().split(/\n(?! )/u).map((line) => line.replace(/^\S+ (\S+) +\S+ /u, '$1 '));

test('nothing is kept before it is known whether there is to be a log, and then all of it', () => {
  note('opened', '/');
  expect(kept.size).toBe(0);
  // Whoever reports that nothing opened has it all the same.
  expect(lines().at(-1)).toBe('INFO opened /');
  kept.set('log', '2026-12-01T00:00:00.000Z abc opened navigate / 1180x760 Mozilla/5.0');
  keepLog(true);
  expect(logText()).not.toContain('Mozilla');
  expect(lines().at(-1)).toBe('INFO opened /');
});

test('an error is its name and its place, without what it quotes', () => {
  noteError(Object.assign(new SyntaxError('Unexpected token \'D\', "Dear Ada, …" is not valid JSON'), { stack: 'SyntaxError: Unexpected token \'D\', "Dear Ada"\n    at read (/assets/main-1.js:2:345)' }));
  expect(lines().at(-1)).toBe('ERROR error SyntaxError Unexpected token …, … is not valid JSON\n    at read (/assets/main-1.js:2:345)');
  noteError('Dear Ada');
  expect(lines().at(-1)).toBe('ERROR error string');
});

test('only the latest stay, and the steps push out nothing that went wrong', () => {
  keepLog(false);
  keepLog(true);
  noteError('x', 'first');
  for (let n = 0; n < 1000; n += 1) note('step', n);
  expect(lines()).toHaveLength(301);
  expect([lines()[0], lines().at(-1)]).toEqual(['ERROR first string', 'INFO step 999']);
  for (let n = 0; n < 1000; n += 1) warn('GET', n);
  expect(lines()).toHaveLength(400);
  expect([lines()[0], lines().at(-1)]).toEqual(['INFO step 700', 'WARN GET 999']);
});

test('what does not fit goes by the step first, and whole', () => {
  const log = ['1 INFO  a one', '2 ERROR a two\n    at x (/y.js:1:2)', '3 INFO  a three', '4 WARN  a four'];
  const cut = (most: number) => shorter(log.join('\n'), (part) => part.length <= most);
  expect(cut(999)).toBe(log.join('\n'));
  expect(cut(60)).toBe(log.slice(1).filter((_, at) => at !== 1).join('\n'));
  expect(cut(20)).toBe(log[3]!);
  expect(cut(3)).toBe('');
});

test('where there is to be none, what was there goes', () => {
  keepLog(false);
  note('step');
  expect(logText()).toBe('');
});
