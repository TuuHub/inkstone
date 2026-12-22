// The face somebody goes by where they have no picture: one number, from which
// the same face is drawn wherever it is shown (client/face/draw.ts).

/** Which two of a palette's five colours meet. It is what tells two small faces apart. */
export const PAIRS = 20;
const MOST = 0xffffffff;
export const SPAN = Math.floor(MOST / PAIRS);

export const isFace = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MOST;
export const faceOf = (pair: number, rest: number): number => (rest % SPAN) * PAIRS + (pair % PAIRS);

const any = (below: number) => crypto.getRandomValues(new Uint32Array(1))[0]! % below;

/** New faces, each in colours of its own and in none that are `taken` while there are others. */
export function newFaces(count: number, taken: readonly number[] = []): number[] {
  const used = new Set(taken.map((face) => face % PAIRS));
  const free = Array.from({ length: PAIRS }, (_, pair) => pair).map((pair) => ({ pair, at: any(1000) + (used.has(pair) ? 1000 : 0) })).sort((a, b) => a.at - b.at);
  return Array.from({ length: count }, (_, index) => faceOf(free[index % PAIRS]!.pair, any(SPAN)));
}
