import { describe, expect, test } from 'bun:test';

import { Flight, SPARK } from '../src/client/smash/flight.ts';
import { Pace } from '../src/client/smash/pace.ts';
import { Pile } from '../src/client/smash/pile.ts';
import { calledUp, programme, SHOWS } from '../src/client/smash/shows.ts';
import { Sound, WAVES } from '../src/client/smash/sound.ts';
import { composed, duangs, landed } from '../src/client/smash/typed.ts';

/** What is struck while an input method holds one thing after the other. */
const struck = (...holds: string[]) => holds.map((now, n) => composed(holds[n - 1] ?? '', now));

describe('what a hand did, read from what an input method holds', () => {
  test('every key of it is one blow', () => {
    expect(struck('w', 'wo', "wo'q", "wo'qu")).toEqual(['w', 'o', 'q', 'u']);
    expect(struck('w', 'wo', 'wo q', 'wo qu')).toEqual(['w', 'o', 'q', 'u']);
    expect(struck('k', 'か', 'かn', 'かん', '感')).toEqual(['k', 'か', 'n', 'ん', '感']);
    expect(struck('ㅎ', '하', '한')).toEqual(['ㅎ', '하', '한']);
    // Not one half of a letter.
    expect(struck('𠮷')).toEqual(['𠮷']);
  });
  test('one that is taken back is no blow, and neither is nothing', () => {
    expect(struck('wo', 'w', 'w', '')).toEqual(['o', 'fewer', null, 'fewer']);
  });
  test('what was chosen comes down whole, and what stands as it was typed has done so already', () => {
    expect(landed("wo'qu", '我去')).toEqual(['我', '去']);
    expect(landed('ni', '你 好，')).toEqual(['你', '好', '，']);
    expect(landed('duang', 'duang')).toEqual([]);
    expect(landed("du'ang", 'duang')).toEqual([]);
    expect(landed('かん', 'かん')).toEqual(['か', 'ん']);
    expect(landed('wo', '')).toEqual([]);
  });
});

test('every sound is one: loud at first, never beyond what a speaker does, and silent at its end', () => {
  for (const [name, make] of Object.entries(WAVES)) {
    const points = make();
    const loudest = (from: number, to: number) => points.subarray(Math.floor(from * points.length), Math.floor(to * points.length)).reduce((most, point) => Math.max(most, Math.abs(point)), 0);
    expect([name, points.every((point) => Math.abs(point) <= 1)]).toEqual([name, true]);
    expect(loudest(0, 0.2)).toBeGreaterThan(0.6);
    expect(loudest(0.995, 1)).toBeLessThan(0.02);
  }
});

describe('what falls', () => {
  const FLOOR = 600;
  const thrown = (many: number) => {
    const air = new Flight();
    for (let n = 0; n < many; n++) air.add({ kind: SPARK, x: 200, y: 200, vx: (n % 9) * 200 - 800, vy: -300, colour: [1, 1, 1], life: 9, long: 1, wide: 1, falls: 2100, lands: true });
    return air;
  };
  /** How high they all are, sixty times a second. */
  const seen = (air: Flight, seconds: number) => Array.from({ length: seconds * 60 }, () => { air.step(1 / 60, FLOOR, 390); return air.heights(FLOOR); });

  test('comes to the floor, hops up from it more than once, and lies there', () => {
    const all = seen(thrown(200), 6);
    expect(Math.min(...all.flat())).toBeGreaterThanOrEqual(0);
    for (let n = 0; n < 200; n++) {
      const way = all.map((heights) => heights[n]!);
      const hops = way.filter((height, at) => at > 1 && way[at - 1]! < 8 && way[at - 2]! >= way[at - 1]! && height > way[at - 1]!).length;
      expect(hops).toBeGreaterThan(1);
      expect(way.at(-1)).toBeLessThan(8);
    }
    // They are still there, and have not gone out on the way.
    expect(all.at(-1)).toHaveLength(200);
  });
  test('what lies there is thrown up by the next blow, and most where that was', () => {
    const air = thrown(200);
    seen(air, 6);
    air.jolt(600, 200, FLOOR);
    expect(Math.max(...seen(air, 1).flat())).toBeGreaterThan(20);
  });
});

describe('the large ones, that are in each other\'s way', () => {
  const [FLOOR, WIDE] = [600, 390];
  const heap = (many: number) => {
    const pile = new Pile(80);
    for (let n = 0; n < many; n++) pile.add({ cell: 0, x: 60 + (n * 37) % 270, y: -n * 12, r: 12 + (n % 5) * 2, vx: (n % 7) * 60 - 180, life: 60 });
    return pile;
  };
  const wait = (pile: Pile, seconds: number) => { for (let n = 0; n < seconds * 60; n++) pile.step(1 / 60, FLOOR, WIDE); };

  test('fall into a heap, and lie in it one beside and upon the other', () => {
    const pile = heap(60);
    wait(pile, 9);
    expect(pile.all).toHaveLength(60);
    for (const { x, y, r } of pile.all) {
      expect(y + r * 0.84).toBeLessThanOrEqual(FLOOR + 0.01);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(WIDE);
    }
    // Not all in one row, and none within another.
    expect(Math.min(...pile.all.map(({ y }) => y))).toBeLessThan(FLOOR - 50);
    const within = pile.all.flatMap((a, n) => pile.all.slice(n + 1).map((b) => 1 - Math.hypot(a.x - b.x, a.y - b.y) / ((a.r + b.r) * 0.84)));
    expect(Math.max(...within)).toBeLessThan(0.3);
    const before = pile.all.map(({ x, y }) => ({ x, y }));
    wait(pile, 1);
    expect(Math.max(...pile.all.map(({ x, y }, n) => Math.hypot(x - before[n]!.x, y - before[n]!.y)))).toBeLessThan(6);
  });
  test('are thrown up by a blow, make room for newer ones, and go', () => {
    const pile = heap(60);
    wait(pile, 9);
    const top = Math.min(...pile.all.map(({ y }) => y));
    pile.jolt(900, 200, FLOOR);
    wait(pile, 0.15);
    expect(Math.min(...pile.all.map(({ y }) => y))).toBeLessThan(top - 20);
    for (let n = 0; n < 60; n++) pile.add({ cell: 1, x: 200, y: 0, r: 12, life: 60 });
    wait(pile, 0.5);
    expect(pile.all).toHaveLength(80);
    wait(pile, 61);
    expect(pile.all).toHaveLength(0);
  });
});

describe('what is shown', () => {
  test('every show once, and the fireworks first', () => {
    const names = programme().map(({ name }) => name);
    expect(names[0]).toBe('fireworks');
    expect(names.toSorted()).toEqual(SHOWS.map(({ name }) => name).toSorted());
  });
  test('the word is counted as it is finished, and three of them are enough', () => {
    for (const typed of ['duang duang duang', 'duangduangduang', 'so Duang, duang! DUANG']) expect([typed, duangs(typed)]).toEqual([typed, 3]);
    expect(duangs('duang')).toBe(1);
    expect(duangs('duang duang')).toBe(2);
    // Between them stands nothing else, and only its last letter counts.
    expect(duangs('duang then duang')).toBe(1);
    for (const typed of ['', 'dua', 'duang ', 'duang duang d', 'the ring rang and sang']) expect([typed, duangs(typed)]).toEqual([typed, 0]);
  });
  test('a word calls up what it says, once it is finished', () => {
    expect(calledUp('这个牛')).toBeNull();
    expect(calledUp('这个牛逼')).toContain('🍺');
    expect(calledUp('HaHa')).toContain('😂');
    expect(calledUp('')).toBeNull();
  });
});

test('once it has ended nothing is heard of it, however late it comes', () => {
  let opened = 0;
  const before = globalThis.AudioContext;
  globalThis.AudioContext = class { constructor() { opened++; throw new Error('heard'); } } as unknown as typeof AudioContext;
  try {
    const sound = new Sound();
    expect(() => sound.play('omen')).toThrow('heard');
    sound.end();
    sound.play('quack', 0, 1, 0, true);
    expect(opened).toBe(1);
  } finally { globalThis.AudioContext = before; }
});

describe('how much a machine can bear', () => {
  const after = (...frames: number[]) => { const pace = new Pace(); for (const seconds of frames) pace.took(seconds); return pace.bears; };
  const often = (seconds: number, times: number) => Array.from({ length: times }, () => seconds);
  test('a fast one gets all of it, also after a frame that came late', () => {
    expect(after(...often(1 / 60, 100))).toBe(1);
    expect(after(...often(1 / 60, 100), 3, ...often(1 / 60, 100))).toBe(1);
  });
  test('the slower it is the less it gets, within a few seconds', () => {
    expect(after(...often(0.04, 75))).toBeLessThan(0.13);
    expect(after(...often(0.25, 8))).toBeLessThan(0.2);
    // The slowest of all most of all.
    expect(after(...often(1, 4))).toBeLessThan(0.13);
  });
  test('and once it is fast again there is more', () => {
    expect(after(...often(0.1, 30), ...often(1 / 120, 700))).toBe(1);
  });
});
