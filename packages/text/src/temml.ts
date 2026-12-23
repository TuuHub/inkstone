import temml from 'temml';

import type { Drawing } from './maths.ts';

const kept = new Map<string, string | null>();
const MOST = 500;

/** What draws formulas, for `bringMaths`. */
export const byTemml: Drawing = (tex, display) => {
  const key = `${display ? 1 : 0}${tex}`;
  let drawn = kept.get(key);
  if (drawn === undefined) {
    try {
      drawn = temml.renderToString(tex, { displayMode: display, annotate: true, throwOnError: true, trust: false, maxSize: [20, 20], maxExpand: 1000 });
    } catch {
      drawn = null;
    }
    if (kept.size >= MOST) kept.clear();
    kept.set(key, drawn);
  }
  return drawn;
};
