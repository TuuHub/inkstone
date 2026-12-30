// A preview can grow with the frame it is in, or alternate between two heights.
// For each sequence of busy and quiet frames, a burst ends and a later resize is heard.
const root = process.env.ROOT ?? new URL('../..', import.meta.url).pathname;
const { boundedResize } = await import(`${root}/src/client/editor/resize.ts`) as typeof import('../../src/client/editor/resize.ts');
const frames = new Map<number, FrameRequestCallback>();
let id = 0;
globalThis.requestAnimationFrame = (fn) => { frames.set(++id, fn); return id; };
globalThis.cancelAnimationFrame = (key) => { frames.delete(key); };
const tick = () => {
  const callbacks = [...frames.values()];
  frames.clear();
  for (const callback of callbacks) callback(0);
};
const wrong = new Set<string>();
for (let sequence = 0; sequence < 4096; sequence++) {
  frames.clear();
  let heard = 0;
  const resize = boundedResize(() => { heard++; });
  let run = 0;
  for (let i = 0; i < 12; i++) {
    tick();
    if (!(sequence & (1 << i))) { run = 0; continue; }
    const before = heard;
    resize();
    run++;
    if (run === 1 && heard === before) wrong.add('later-content-is-missed');
    if (run === 12 && heard === before + 1) wrong.add('resize-never-stops');
  }
}
console.log(`4096 resize sequences, ${wrong.size} wrong`, [...wrong]);
process.exit(wrong.size ? 1 : 0);
