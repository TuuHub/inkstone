import { describe, expect, test } from 'bun:test';

import { Flight, SPARK } from '../src/client/smash/flight.ts';
import { WAVES } from '../src/client/smash/sound.ts';
import { composed, landed } from '../src/client/smash/typed.ts';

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
