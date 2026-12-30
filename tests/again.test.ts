// How often a page asks whether something is new, which each time wakes a server that is paid by the day.

import { afterEach, expect, jest, setSystemTime, test } from 'bun:test';

import { lookAgain, type Again } from '../src/client/again.ts';

const before = { window: globalThis.window, document: globalThis.document };
let page: Again | null = null;
afterEach(() => { page?.stop(); jest.useRealTimers(); setSystemTime(); Object.assign(globalThis, before); });

const MINUTE = 60_000;
function open(every: number, most?: number) {
  jest.useFakeTimers();
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  Object.assign(globalThis, { window: { setTimeout: (...given: Parameters<typeof setTimeout>) => setTimeout(...given), clearTimeout: (timer: never) => clearTimeout(timer) }, document });
  let looks = 0;
  page = lookAgain(() => { looks += 1; }, () => every, most);
  return {
    document,
    passes: (ms: number) => { const was = looks; for (let gone = 0; gone < ms; gone += 1000) jest.advanceTimersByTime(1000); return looks - was; },
    touch: () => document.dispatchEvent(new Event('pointermove')),
    see: (is: boolean) => { const was = looks; document.visibilityState = is ? 'visible' : 'hidden'; document.dispatchEvent(new Event('visibilitychange')); return looks - was; },
  };
}

test('a page that nobody touches asks less and less, and at once when somebody is back', () => {
  const { passes, touch } = open(4000);
  expect(passes(30_000)).toBeGreaterThanOrEqual(7);
  // All night, and then some.
  const night = passes(12 * 60 * MINUTE);
  expect(night).toBeGreaterThan(100);
  expect(night).toBeLessThan(200);
  touch();
  expect(passes(1000)).toBe(1);
  expect(passes(20_000)).toBeGreaterThanOrEqual(4);
});

test('one that is touched, or where something comes, asks as often as ever', () => {
  const { passes, touch } = open(15_000);
  let looks = 0;
  for (let n = 0; n < 60; n += 1) { touch(); looks += passes(MINUTE); }
  expect(looks).toBeGreaterThanOrEqual(230);
  passes(60 * MINUTE);
  page!.came();
  expect(passes(MINUTE)).toBeGreaterThanOrEqual(4);
});

test('one that is not seen asks nothing, and at once when it is seen again', () => {
  const { passes, see } = open(120_000, 60 * MINUTE);
  see(false);
  expect(passes(60 * MINUTE)).toBe(0);
  expect(see(true)).toBe(1);
  // Also when they were away for a moment only.
  see(false);
  expect(see(true)).toBe(1);
});

test('one that was left asks nothing more, whatever still comes', () => {
  const { passes, touch } = open(4000);
  passes(60 * MINUTE);
  page!.stop();
  page!.came();
  touch();
  expect(passes(60 * MINUTE)).toBe(0);
});
