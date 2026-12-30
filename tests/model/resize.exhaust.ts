// A preview can grow with the frame it is in or alternate between two heights.
// At each paint an independent change can take the place of the frame's own feedback.
import { boundedResize } from '../../src/client/editor/resize.ts';

const wrong = new Set<string>();
for (const feedback of [(h: number) => h + 24, (h: number) => h === 140 ? 260 : 140]) {
  for (let sequence = 0; sequence < 4096; sequence++) {
    let height = 140;
    let applied = 0;
    const resize = boundedResize(() => height, (next) => { applied = next; height = feedback(next); });
    for (let i = 0; i < 12; i++) {
      const independent = sequence & (1 << i);
      if (independent) height = 1000 + i;
      resize();
      if (independent && applied !== 1000 + i) wrong.add('final-height-is-missed');
    }
    // After the last change there is only the effect of the frame itself.
    for (let i = 0; i < 12; i++) resize();
    const last = applied;
    resize();
    if (applied !== last) wrong.add('resize-never-stops');
  }
}
console.log(`8192 resize sequences, ${wrong.size} wrong`, [...wrong]);
process.exit(wrong.size ? 1 : 0);
