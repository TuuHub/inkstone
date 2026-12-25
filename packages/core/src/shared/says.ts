// What a site says of itself, in a file it hands to anybody who asks: where its
// posts are, where a draft can be seen, which blocks it draws. Nobody has to
// type that here then. What somebody sets in here goes before it, and what is
// left empty is as the site says.

import type { BlockField } from './blocks/define.ts';
import type { SpaceFields } from './model.ts';

/** Where the file is, unless the front page names another place with `<link rel="inkstone">`. */
export const SAYS_AT = '/.well-known/inkstone.json';

/** What of a space it can say, by the names the file has for it. */
export const SAID = { posts: 'address', translations: 'translation', pages: 'pages', drafts: 'draft', time_zone: 'zone', draws: 'draws', fields: 'fields' } as const satisfies Record<string, keyof SpaceFields>;
export type Said = Pick<SpaceFields, (typeof SAID)[keyof typeof SAID]>;
/** `at`: the file it was read from. */
export type Says = Partial<Said> & { at: string };

type Saying = Partial<Said> & { says?: Says | null };
const NONE = { draws: [] as string[], fields: [] as BlockField[] };

/** The site's own first, then those that somebody added here. */
export const fieldsWith = ({ fields, says }: Saying): BlockField[] => {
  if (!says?.fields?.length) return fields ?? NONE.fields;
  const theirs = says.fields;
  return [...theirs, ...(fields ?? []).filter(({ key }) => !theirs.some((field) => field.key === key))];
};
export const drawsWith = ({ draws, says }: Saying): string[] => (says?.draws?.length ? [...new Set([...says.draws, ...(draws ?? [])])] : draws ?? NONE.draws);

/** Where things are, as they are set here or else as the site says. */
export const placesOf = ({ address, translation, pages, draft, zone, says }: Saying): Pick<SpaceFields, 'address' | 'translation' | 'pages' | 'draft' | 'zone'> => ({
  address: address || says?.address || '',
  // Those for the site's own posts say nothing about posts that are put elsewhere here.
  translation: translation || (address ? '' : says?.translation ?? ''),
  pages: pages || says?.pages || '',
  draft: draft || says?.draft || '',
  zone: zone || says?.zone || '',
});

/**
 * What the drafts of a site are shown on: a page the site has for them, a page
 * of a post that is out, or the built-in reader. `why` nothing was borrowed:
 * there is no such post yet, its page did not come, or one came that the post is not in.
 */
export type Look = { by: 'site' } | { by: 'post'; url: string } | { by: 'reader'; why: 'new' } | { by: 'reader'; why: 'shut' | 'other'; url: string };
