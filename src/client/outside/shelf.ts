// What an import reads, with what only a post of this app says of itself.

import type { Incoming as Read, Shelf as Found } from '#import/shelf.ts';
import type { BlockFields } from '#core/shared/blocks/define.ts';
import { ID, isDeferral, KEPT_AS, STAGES, type Fact, type KeptAs, type Stage } from '#core/shared/model.ts';
import { isSetup, type PageSetup } from '#typst/setup.ts';
import { isNumbering } from '#text/numbering.ts';
import type { Boxes } from '#import/spelled.ts';

export interface Incoming extends Read {
  /** How it lies on paper, how its headings count, what it says of itself under its title, and what it began as. */
  sheet?: PageSetup;
  numbering?: string;
  facts?: Fact[];
  template?: string;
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

function jsonIn(said: unknown): object | null {
  try {
    const value: unknown = JSON.parse(String(said));
    return typeof value === 'object' ? value : null;
  } catch { return null; }
}
/** What it has from a template, or could have. */
function rulesIn(more: Record<string, unknown>): Pick<Incoming, 'sheet' | 'numbering' | 'facts' | 'template' | 'paywall'> {
  const { numbering, template, access } = more;
  const sheet = jsonIn(more.sheet);
  const facts = Object.entries(jsonIn(more.facts) ?? {}).filter((fact): fact is [string, string] => typeof fact[1] === 'string').slice(0, 20).map(([name, value]) => ({ name: name.slice(0, 80), value: value.slice(0, 500) }));
  return {
    ...(sheet && isSetup(sheet) ? { sheet } : {}), ...(typeof numbering === 'string' && numbering && isNumbering(numbering) ? { numbering } : {}),
    ...(facts.length ? { facts } : {}), ...(typeof template === 'string' && ID.test(template) ? { template } : {}),
    ...(access === 'members' ? { paywall: access } : {}),
  };
}

/** An export keeps the site's answers together: the site can have a field called title too. */
function fieldsIn(said: unknown) {
  const fields = typeof said === 'string' && said.startsWith('{') ? jsonIn(said) : null;
  if (!fields) return null;
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || (Array.isArray(value) && value.every((one) => typeof one === 'string'))));
}

/** A post that was a file, with what it says on top that only this app does. */
export function withOwn({ id, ...post }: Read): Incoming {
  const { stage, deferred, kept_as, fields } = post.more ?? {};
  const answers = fieldsIn(fields);
  const how = STAGES.find((known) => known === stage);
  const kept = KEPT_AS.find((known) => known === kept_as);
  return {
    ...post, ...(id && ID.test(id) ? { id } : {}),
    ...(answers ? { more: { ...post.more, ...answers } } : {}),
    ...rulesIn(post.more ?? {}), ...(how ? { stage: how } : {}), ...(isDeferral(deferred) ? { deferred } : {}), ...(kept ? { keptAs: kept } : {}),
  };
}
