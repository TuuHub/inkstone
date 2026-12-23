// What spaces are called. No two go by the same name, or nobody could tell
// which one is meant.

import type { Space } from './model.ts';
import { zh } from './words/zh.ts';

type Named = Pick<Space, 'id' | 'name' | 'kind'>;

/** What one without a name of its own goes by, in each language of the interface. */
const USUAL: Record<Space['kind'], string[]> = { site: ['Posts', zh.Posts], notes: ['Notes', zh.Notes] };
const plain = (name: string) => name.normalize('NFKC').replace(/\s+/gu, '').toLowerCase();
const namesOf = ({ name, kind }: Pick<Named, 'name' | 'kind'>) => (name.trim() ? [name] : USUAL[kind]).map(plain);

/** Whether another one goes by it, letters large or small and spaces aside. */
export function nameTaken(space: Pick<Named, 'name' | 'kind'> & { id?: string }, spaces: readonly Named[]): boolean {
  const mine = namesOf(space);
  return spaces.some((other) => other.id !== space.id && namesOf(other).some((name) => mine.includes(name)));
}

/** `Notes`, or `Notes 2` when there are some already. */
export function freeName(name: string, spaces: readonly Named[]): string {
  for (let number = 1; ; number += 1) {
    const next = number === 1 ? name : `${name} ${number}`;
    if (!nameTaken({ name: next, kind: 'notes' }, spaces)) return next;
  }
}

/** What the server calls one that comes without a name, or with one that is taken. */
export const givenName = ({ name, kind }: Pick<Named, 'name' | 'kind'>, lang: string, spaces: readonly Named[]): string =>
  freeName(name.trim() || (kind === 'site' ? ['Site', zh['Site@kind']] : USUAL.notes)[lang.startsWith('zh') ? 1 : 0]!, spaces);
