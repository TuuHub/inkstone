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

/** What keeps it from being drawn, where that can be said in a word: a command nobody knows, or a sign that is missing. */
export function wrongIn(tex: string): { unknown: string } | { missing: string } | null {
  try {
    temml.renderToString(tex, { throwOnError: true, trust: false, maxExpand: 1000 });
    return null;
  } catch (error) {
    const said = String(error instanceof Error ? error.message : error);
    const unknown = /^\s*(?:Unsupported function name: |No such environment: )(\\?[\p{L}*@]+)/u.exec(said)?.[1];
    if (unknown) return { unknown };
    const missing = /[Ee]xpected '(\}|\]|\\right)'/u.exec(said)?.[1];
    return missing ? { missing } : null;
  }
}
