// Reads what a site says of itself; see shared/says.ts. The file is there for
// everybody, and what is in it is gone by without asking, so an address in it
// has to be at the very site that hands it out: the key to a draft goes there.

import { whyNot } from '../shared/blocks/define.ts';
import { readFields } from '../shared/model.ts';
import { SAID, type Says } from '../shared/says.ts';

/** `name`: what the site calls itself. `wrong`: the first thing that will not do, and nothing is taken then. */
export type Heard = { says: Says; name: string } | { wrong: { /** Which of them, or none for all of it. */ name: string; why: string } };

const NEEDS: Partial<Record<keyof typeof SAID, readonly string[]>> = { posts: ['{slug}'], translations: ['{slug}', '{lang}'], pages: ['{slug}'], drafts: ['{key}'] };

/** `at`: where it was. */
export function readSays(text: string, at: string): Heard {
  const wrong = (name: string, why: string): Heard => ({ wrong: { name, why } });
  let file: Record<string, unknown>;
  try { file = JSON.parse(text) as Record<string, unknown>; } catch { return wrong('', 'This is not JSON'); }
  if (typeof file !== 'object' || file === null || Array.isArray(file)) return wrong('', 'This is not JSON');
  const { origin } = new URL(at);
  const set: Record<string, unknown> = {};
  for (const [name, field] of Object.entries(SAID) as [keyof typeof SAID, (typeof SAID)[keyof typeof SAID]][]) {
    const value = file[name] ?? '';
    if (value === '') continue;
    const needs = NEEDS[name];
    if (needs) {
      const address = String(value).replace(/^\/(?!\/)/u, `${origin}/`);
      if (URL.parse(address.replaceAll(/[{}]/gu, ''))?.origin !== origin) return wrong(name, 'Has to be at this site');
      const mark = needs.find((one) => !address.includes(one));
      if (mark) return wrong(name, `Needs ${mark}`);
      set[field] = address;
    } else set[field] = value;
    if ('bad' in readFields('space', { [field]: set[field] })) return wrong(name, name === 'fields' ? whyNot('fields', value) ?? '' : 'This will not do');
  }
  return { says: { at, ...set }, name: typeof file.name === 'string' ? file.name.replace(/\s+/gu, ' ').trim().slice(0, 80) : '' };
}
