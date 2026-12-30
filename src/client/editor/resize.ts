// After repeated resizes, measure the effect of our own write once. Ignore that
// height, but still follow an image loading or text rewrapping at a new width.
const LIMIT = 8;

export function boundedResize(measure: () => number, resize: (height: number) => void): () => void {
  let run = 0;
  let feedback: number | undefined;
  return () => {
    const height = measure();
    if (height === feedback) return;
    resize(height);
    if (++run >= LIMIT) {
      feedback = measure();
      run = 0;
    } else feedback = undefined;
  };
}
