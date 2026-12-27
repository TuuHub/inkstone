// Hundreds of storms nobody has seen before, several at a time.
//
//     bun tests/storms.ts 600           that many, from anywhere
//     bun tests/storms.ts 600 4000000   the same again
//
// What goes wrong hangs on the timing, and that on what ran just before in the
// same process. So a storm that fails is told with those that led up to it.

import { cpus } from 'node:os';

const EACH = 25;
const LIMIT_MS = 10 * 60_000;
const [count = 600, from = Math.floor(Math.random() * 1_000_000_000)] = process.argv.slice(2).map(Number);
const starts = Array.from({ length: Math.ceil(count / EACH) }, (_, index) => from + index * EACH);
const again: string[] = [];
let done = 0;

async function work(hand: number): Promise<void> {
  for (let first = starts.shift(); first !== undefined; first = starts.shift()) {
    const last = Math.min(first + EACH, from + count) - 1;
    // Each storm has a port of its own, below those that the system gives away.
    const child = Bun.spawn(['bun', 'tests/storm.ts', String(first), String(last)], { env: { ...process.env, PORTS: String(5000 + hand * 100) }, stdout: 'pipe', stderr: 'pipe', timeout: LIMIT_MS });
    const [out, errors] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    const whole = new Set([...out.matchAll(/^(\d+) \{"words"/gmu)].map(([, seed]) => Number(seed)));
    const failed = Array.from({ length: last - first + 1 }, (_, index) => first + index).filter((seed) => !whole.has(seed));
    done += whole.size;
    console.log(`${first} to ${last}: ${failed.length ? `${failed.length} FAILED` : 'nothing lost'}`);
    if (!failed.length) continue;
    console.log(out.split('\n').filter((line) => !/^\d+ \{"words"/u.test(line)).join('\n'), errors.slice(-3000));
    again.push(`bun tests/storm.ts ${first} ${failed[0]}`);
  }
}
await Promise.all(Array.from({ length: Math.min(cpus().length, 8) }, (_, hand) => work(hand)));

console.log(`${done} of ${count} storms from ${from} on lost nothing.`);
if (again.length) console.log(`To see it again, a few times over, as not every run goes wrong:\n${again.join('\n')}`);
process.exit(done === count ? 0 : 1);
