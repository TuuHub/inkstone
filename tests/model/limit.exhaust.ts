// What lets only so many run at a time (`limited`), on the code itself: work is put in line,
// comes to an end or fails, those waiting are let go of, and more is put in after. Never more run
// than may, they begin in the order they came, a place that is freed is taken at once by the
// next in line, and what was let go of never begins.
// Bounds: room for one, two or three, and every order of seven such things.
const root = process.env.ROOT ?? new URL('../..', import.meta.url).pathname;
const { limited } = await import(`${root}/packages/speech/src/limit.ts`) as typeof import('../../packages/speech/src/limit.ts');

/** `end` and `fail`: the one that began first of those still running, or last. */
const ACTS = ['add', 'end', 'end-last', 'fail', 'clear'] as const;
const LONG = 7;

const broke = new Map<string, string>();
const settle = async () => { for (let n = 0; n < 8; n += 1) await null; };
async function go(atOnce: number, acts: string[]): Promise<void> {
  const limit = limited(atOnce);
  const running: { at: number; end: () => void; fail: () => void }[] = [];
  /** As it should be: who waits, and who has begun. */
  const line: number[] = [];
  const should: number[] = [];
  const begun: number[] = [];
  let [put, here] = [0, 0];
  const note = (rule: string) => { if (!broke.has(rule)) broke.set(rule, `${atOnce} at once: ${acts.join(', ')}; began ${begun}, should ${should}`); };
  for (const act of acts) {
    if (act === 'add') {
      const at = put;
      put += 1;
      if (here < atOnce) { here += 1; should.push(at); } else line.push(at);
      void limit(() => new Promise<void>((done, failed) => { begun.push(at); running.push({ at, end: done, fail: () => failed(new Error('no')) }); })).catch(() => undefined);
    } else if (act === 'clear') {
      limit.clearQueue();
      line.length = 0;
    } else {
      const one = act === 'end-last' ? running.pop() : running.shift();
      if (!one) continue;
      const next = line.shift();
      if (next === undefined) here -= 1;
      else should.push(next);
      one[act === 'fail' ? 'fail' : 'end']();
      // Somebody who comes while the place changes hands is not let in before whoever waits.
      if (act === 'fail') { const at = put; put += 1; if (here < atOnce) { here += 1; should.push(at); } else line.push(at); queueMicrotask(() => void limit(() => new Promise<void>((done, failed) => { begun.push(at); running.push({ at, end: done, fail: () => failed(new Error('no')) }); })).catch(() => undefined)); }
    }
    await settle();
    if (running.length > atOnce) note('no-more-than-may');
    if (begun.join() !== should.join()) note('each-in-its-turn');
  }
}

let ways = 0;
async function all(acts: string[]): Promise<void> {
  if (acts.length === LONG) {
    for (const atOnce of [1, 2, 3]) { ways += 1; await go(atOnce, acts); }
    return;
  }
  for (const act of ACTS) await all([...acts, act]);
}
await all([]);
console.log(`${ways} ways, ${broke.size} rules broken`);
for (const [rule, how] of broke) console.log(`${rule}: ${how}`);
process.exit(broke.size ? 1 : 0);
