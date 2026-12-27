/** Lets no more than `atOnce` run at a time; the others wait their turn, in the order they came. */
export function limited(atOnce: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  const run = async <T>(work: () => Promise<T>): Promise<T> => {
    if (running >= atOnce) await new Promise<void>((turn) => waiting.push(turn));
    else running += 1;
    try {
      return await work();
    } finally {
      // The place goes to the next one, so that nobody who comes now is let in before it.
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
  return Object.assign(run, {
    /** Those still waiting are let go of: their work never begins. */
    clearQueue: () => { waiting.length = 0; },
    map: <T, U>(all: readonly T[], work: (one: T, at: number) => Promise<U>): Promise<U[]> => Promise.all(all.map((one, at) => run(() => work(one, at)))),
  });
}
