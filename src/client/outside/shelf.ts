// What an import reads, with what only a post of this app says of itself.

import type { Incoming as Read, Shelf as Found } from '#import/shelf.ts';
import type { BlockFields } from '#core/shared/blocks/define.ts';
import { ID, isDeferral, KEPT_AS, STAGES, type KeptAs, type Stage } from '#core/shared/model.ts';
import { isSetup, type PageSetup } from '#core/shared/sheet.ts';
import type { Boxes } from '#import/spelled.ts';

export interface Incoming extends Read {
  /** How it lies on paper. */
  sheet?: PageSetup;
  /** How far along a draft was, and whether it was put off. */
  stage?: Stage;
  deferred?: string;
  /** No post, but kept here to be used again. */
  keptAs?: KeptAs;
}
export interface Shelf extends Omit<Found, 'posts'> {
  posts: Incoming[];
  /** Blocks somebody made, when it came from here. */
  blocks?: BlockFields[];
}

/** How a text here writes what Markdown has no sign for. */
export const BOXES: Boxes = {
  fold: (title, inside) => `:::toggle ${title}\n${inside}\n:::`,
  sign: (sign, inside) => `:::callout${sign ? ` ${sign}` : ''}\n${inside}\n:::`,
};

function setupIn(said: unknown): PageSetup | null {
  try {
    const sheet: unknown = JSON.parse(String(said));
    return isSetup(sheet) ? sheet : null;
  } catch { return null; }
}

/** A post that was a file, with what it says on top that only this app does. */
export function withOwn({ id, ...post }: Read): Incoming {
  const { sheet, stage, deferred, kept_as } = post.more ?? {};
  const setup = setupIn(sheet);
  const how = STAGES.find((known) => known === stage);
  const kept = KEPT_AS.find((known) => known === kept_as);
  return {
    ...post, ...(id && ID.test(id) ? { id } : {}),
    ...(setup ? { sheet: setup } : {}), ...(how ? { stage: how } : {}), ...(isDeferral(deferred) ? { deferred } : {}), ...(kept ? { keptAs: kept } : {}),
  };
}
