// Formulas written in Typst. The text keeps them in LaTeX as well, which is
// what everything else reads, so this only comes to those who write in it.

import { late } from '../sync/renew.ts';

type Typst = typeof import('./typst-late.ts');

let here: Typst | null = null;
let coming: Promise<Typst | null> | null = null;
export const typstHere = (): Typst | null => here;
export const bringTypst = (): Promise<Typst | null> =>
  coming ??= late(() => import('./typst-late.ts')).then((typst) => { here = typst; return typst; }, () => { coming = null; return null; });
