// ResizeObserver fires after animation callbacks. One paint with no resize
// separates a new change (a picture loaded, for instance) from the same burst.
const LIMIT = 8;

export function boundedResize(resize: () => void): () => void {
  let run = 0;
  let frame = 0;
  return () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => { run = 0; }); });
    run++;
    if (run > LIMIT) return;
    resize();
  };
}
