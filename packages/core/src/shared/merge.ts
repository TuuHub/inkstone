// How two that change one post, note or setting are brought together. What is
// done is in packages/merge; here is which field is written in which way.

import { createMerge, type Fields } from '../../../merge/src/index.ts';

const KINDS = {
  /** Put in and taken out thing by thing. */
  list: new Set(['tags', 'authors', 'langs', 'languages', 'credits', 'draws', 'facts', 'fields', 'words', 'from', 'options']),
  /** Written word by word. */
  text: new Set(['title', 'excerpt', 'seoTitle', 'seoDescription', 'shareImageAlt', 'shareImageCaption', 'name', 'bio', 'label', 'about', 'note']),
  /** Written line by line. */
  lines: new Set(['template', 'css', 'plain', 'example']),
  // All else is one choice.
};

export const { mergeRecord, rebase } = createMerge({
  // The title in another language is `title:en`.
  kindOf(key) {
    const field = key.split(':', 1)[0]!;
    return (['list', 'text', 'lines'] as const).find((kind) => KINDS[kind].has(field));
  },
  // What an agent did is known by its model, and a fact by its name.
  nameOf: ({ id, key, ai, name }) => (id ?? key ?? ai ?? name) as string | undefined,
});

/** Some of a record, by name. A translation nobody wrote yet is empty. */
export const pick = (record: Fields, keys: string[]): Fields => Object.fromEntries(keys.map((key) => [key, record[key] ?? (key.includes(':') ? '' : null)]));
