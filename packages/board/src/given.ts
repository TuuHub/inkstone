// What a board takes from the page it is part of. By itself it colours no code and
// lets through none of the HTML that somebody wrote for a component of their own,
// so whoever forgets to say how shows less, and never what is not to be there.

import { escaped } from './kinds/kind.ts';

export interface Given {
  /** Code in its colours, as HTML: spans whose class is `ink-` and one of the kinds in kinds/content.ts. */
  code: (said: string, language: string) => string;
  /** The HTML of a component that a board brings with it, as far as it can be trusted. It may come from a stranger, and is drawn in the page itself. */
  html: (said: string) => string;
}

export const given: Given = {
  code: (said) => escaped(said),
  html: (said) => said.replace(/<[^>]*>/gu, ' ').replace(/[<>]/gu, '').trim(),
};

/** Once, before anything is drawn. */
export const give = (those: Partial<Given>): void => { Object.assign(given, those); };
