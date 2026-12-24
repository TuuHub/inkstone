// Papers somebody wrote in Typst, as posts to bring in.

import { slugify } from '#core/shared/model.ts';
import { BLANK } from '#import/shelf.ts';
import { fromTypst } from '#typst/read.ts';
import type { Incoming } from './shelf.ts';

export const readTypst = (files: Map<string, string>): Incoming[] => fromTypst(files).map(({ path, title, markdown, description, cover, setup, ...more }) => ({
  ...BLANK, ...more, title, slug: slugify(title), markdown, excerpt: description, folder: '', file: path.split('/').at(-1)!,
  ...(cover ? { cover: { ...cover, by: null } } : {}), ...(setup ? { sheet: setup } : {}),
}));
