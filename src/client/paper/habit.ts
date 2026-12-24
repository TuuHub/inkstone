// How somebody likes their pages, which the next text begins with.

import { setUp, type PageSetup } from '#typst/setup.ts';

/** What is about one text alone: how long it is, and what is to be said on each of its pages. */
const ITS_OWN = ['columns', 'cover', 'contents', 'header', 'footer'] as const satisfies (keyof PageSetup)[];
export const habitIn = (setup: PageSetup | null): PageSetup | null => setUp(setup, Object.fromEntries(ITS_OWN.map((key) => [key, undefined])));
