import { expect, test } from 'bun:test';

import { holds, keepTools, strokeOf, thinned, type Made } from '../src/client/board/tools.ts';
import { itemFrom } from '#widgets/board.ts';

test('a line of the hand that doubles back keeps how far it went', () => {
  expect(thinned([[0, 0], [100, 0], [10, 0]], 0.8)).toEqual([[0, 0], [100, 0], [10, 0]]);
  // Before where it began as well.
  expect(thinned([[0, 0], [-50, 0], [10, 0]], 0.8)).toEqual([[0, 0], [-50, 0], [10, 0]]);
  expect(thinned([[0, 0], [5, 0], [10, 0]], 0.8)).toEqual([[0, 0], [10, 0]]);
});

test('a very long line of the hand is still one a board takes', () => {
  const long = Array.from({ length: 2400 }, (_, i): [number, number] => [i % 800, 20 * Math.floor(i / 800) + 10 * (i % 2)]);
  const { d, ...box } = strokeOf(long, 0.8);
  expect(() => itemFrom({ id: 'a', kind: 'path', ...box, d, view: [box.w, box.h] })).not.toThrow();
  expect([box.w, box.h]).toEqual([799, 50]);
});

test('a line that was being drawn when the canvas was taken down is not finished', () => {
  const heard = new Map<string, (event: unknown) => void>();
  const stage = { addEventListener: (name: string, run: (event: unknown) => void) => { heard.set(name, run); }, removeEventListener: (name: string) => { heard.delete(name); }, focus: () => undefined, setPointerCapture: () => undefined, append: () => undefined };
  let traces = 0;
  const trace = () => ({ classList: { add: () => undefined }, append: () => undefined, remove: () => { traces -= 1; }, setAttribute: () => undefined, namespaceURI: '' });
  const had = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.assign(globalThis, { document: { createElementNS: () => { traces += 1; return trace(); } } });
  try {
    const made: Made[] = [];
    const graph = { clientToLocal: (x: number, y: number) => ({ x, y }), getNodesFromPoint: () => [], zoom: () => 1 };
    const stop = keepTools(stage as never, graph as never, () => 'box', (one) => made.push(one));
    const at = { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, clientX: 0, clientY: 0, target: { closest: () => null }, preventDefault: () => undefined, stopPropagation: () => undefined };
    heard.get('pointerdown')!(at);
    stop();
    expect([...heard.keys()]).toEqual([]);
    // One of the two it made is inside the other.
    expect(traces).toBe(1);
    expect(made).toEqual([]);
  } finally {
    if (had) Object.defineProperty(globalThis, 'document', had); else delete (globalThis as { document?: unknown }).document;
  }
});

test('a board holds no more than its reader takes', () => {
  expect(holds(Array(2000).fill('box'))).toBe(true);
  expect(holds(Array(2001).fill('line'))).toBe(false);
  expect(holds(Array(50).fill('html'))).toBe(true);
  expect(holds(Array(51).fill('html'))).toBe(false);
});
