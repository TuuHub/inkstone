// Which frame is in which, as strangers say it: frames and cards put at random on one another,
// some said to be in a frame, and all of it arranged (`placed`, core/server/board-place.ts). It
// is refused in words or answered, everything keeps a place, and what is said to be in a frame
// is in it, whatever lay where before. And the layout itself (`layOut`, board-layout.ts) ends
// and places everything, also where things are said to be in one another in a circle.
const root = process.env.ROOT ?? new URL('../..', import.meta.url).pathname;
const { boardFrom } = await import(`${root}/packages/widgets/src/board.ts`) as typeof import('#widgets/board.ts');
const { placed } = await import(`${root}/packages/core/src/server/board-place.ts`) as typeof import('#core/server/board-place.ts');
const { layOut } = await import(`${root}/packages/core/src/server/board-layout.ts`) as typeof import('#core/server/board-layout.ts');
const { Mistake } = await import(`${root}/packages/core/src/server/mistake.ts`) as typeof import('#core/server/mistake.ts');

let seed = Number(process.env.SEED ?? 1) * 7919;
const next = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 16) % n;

const broke = new Map<string, string>();
const note = (rule: string, said: string) => { if (!broke.has(rule)) broke.set(rule, said); };

let [arranged, refused] = [0, 0];
for (let run = 0; run < 1500; run += 1) {
  const frames = Array.from({ length: 2 + next(3) }, (_, at) => `f${at}`);
  const ids = [...frames, 'c'];
  const before = boardFrom(JSON.stringify({ board: 1, items: [
    // One on another more often than not.
    ...ids.map((id) => ({ id, kind: id === 'c' ? 'card' : 'frame', x: next(3) * 40, y: next(3) * 40, w: 100 + next(6) * 100, h: 100 + next(5) * 100 })),
    ...Array.from({ length: next(3) }, (_, at) => ({ id: `l${at}`, kind: 'line', from: ids[next(ids.length)]!, to: ids[next(ids.length)]! })),
  ] }));
  const items = Array.from({ length: 1 + next(2) }, () => ({ id: ids[next(ids.length)]!, in: frames[next(frames.length)]! }));
  const said = () => `${JSON.stringify(before.items)} then ${JSON.stringify(items)}`;
  try {
    const done = placed({ arrange: true, items }, before).said as { items: { id: string; x?: number; y?: number; w?: number; h?: number }[] };
    const now = new Map(before.items.map((item) => [item.id, { ...item } as Record<string, any>]));
    for (const item of done.items) now.set(item.id, { ...now.get(item.id), ...item });
    for (const { id, in: frame } of new Map(items.map((item) => [item.id, item])).values()) {
      const [a, b] = [now.get(id)!, now.get(frame)!];
      if (a.x < b.x || a.y < b.y || a.x + a.w > b.x + b.w || a.y + a.h > b.y + b.h) note('what-is-said-to-be-in-a-frame-is', `${id} not in ${frame}: ${said()}`);
    }
    arranged += 1;
  } catch (error) {
    if (!(error instanceof Mistake)) note('it-is-answered', `${String(error)}: ${said()}`);
    refused += 1;
  }

  const things = ids.map((id) => ({ id, kind: id === 'c' ? 'card' : 'frame', w: 100, h: 60, ...(next(3) ? { parent: frames[next(frames.length)]! } : {}) }));
  // Without lines first: with them, a walk up a circle would never come back to say so.
  const loose = layOut(things, []);
  if (things.some(({ id }) => !loose.has(id))) note('every-thing-has-a-box', JSON.stringify(things));
  else layOut(things, [{ from: ids[next(ids.length)]!, to: ids[next(ids.length)]! }]);
}

console.log(`${arranged} boards arranged, ${refused} refused; ${broke.size} rules broken`);
for (const [rule, said] of broke) console.log(`${rule}: ${said}`);
process.exit(broke.size ? 1 : 0);
