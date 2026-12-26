// Where somebody may do something: every reach there can be over two spaces and
// two posts, each held against the rule said once more in the simplest way. The
// rest of shared/may.ts has its proof in model/may.proof.ts; this part asks
// `Object.hasOwn`, which LemmaScript does not have.

import { expect, test } from 'bun:test';

import { ABILITIES, ASKABLE, LENDS, levelIn, LEVELS, may, mayAt, mayIn, maySome, seesPost, seesSpace, way, withLeave, type Ability, type Permission, type Reach, type There } from '#core/shared/may.ts';

const NEEDS: (Permission | Ability)[] = ['read', ...ABILITIES];
const RANK: Record<string, number> = { read: 0, suggest: 1, write: 2, publish: 3, delete: 3, manage: 3 };
const subsets = <T>(all: readonly T[]): T[][] => all.reduce<T[][]>((so, one) => [...so, ...so.map((some) => [...some, one])], [[]]);

/** `a` and `b` may be shared with them; `c` never is, and nobody is let into it unless into all. */
const SPACES = ['a', 'b', 'c'];
const POSTS: There[] = [{ id: 'p', space: 'a' }, { id: 'q', space: 'b' }, { id: 'r', space: 'c' }];
const SHARED = ['a', 'b', 'p', 'q'];

/** What was shared one by one: nothing, or a level, for each of the four. */
const places = SHARED.reduce<Reach['places'][]>((so, id) => so.flatMap((some) => [some, ...LENDS.map((may) => ({ ...some, [id]: { may, since: '2026-01-01T00:00:00Z' } }))]), [{}]);
const grants = (['read', 'suggest', 'write', 'publish'] as const).flatMap((may) => subsets(ABILITIES).map((without) => ({ may, without })));

/** By level and by what was taken out of it, where the space is theirs. */
const own = ({ may, without, spaces }: Reach, need: string, space: string) =>
  (spaces === null || spaces.includes(space)) && RANK[may]! >= RANK[need]! && (need === 'read' || !without.includes(need as Ability));
/** By what was shared alone: up to writing, and nothing that comes with publishing. */
const lent = (reach: Reach, need: string, id: string) => Object.hasOwn(reach.places, id) && RANK[need]! <= RANK.write! && RANK[reach.places[id]!.may]! >= RANK[need]!;

test('what was lent gives no more than it says, and nothing anywhere else', () => {
  const wrong: string[] = [];
  const look = (reach: Reach) => {
    for (const need of NEEDS) {
      let anywhere = false;
      for (const space of SPACES) {
        const found = mayIn(reach, need, space);
        anywhere ||= found;
        if (found !== (own(reach, need, space) || lent(reach, need, space))) wrong.push(`mayIn ${need} ${space} ${JSON.stringify(reach)}`);
      }
      for (const post of POSTS) {
        const found = mayAt(reach, need, post);
        anywhere ||= found;
        if (found !== (own(reach, need, post.space) || lent(reach, need, post.space) || lent(reach, need, post.id))) wrong.push(`mayAt ${need} ${post.id} ${JSON.stringify(reach)}`);
      }
      if (maySome(reach, need) !== anywhere) wrong.push(`maySome ${need} ${JSON.stringify(reach)}`);
    }
    // To see something is to be able to read it.
    for (const space of SPACES) if (seesSpace(reach, space) !== mayIn(reach, 'read', space)) wrong.push(`seesSpace ${space} ${JSON.stringify(reach)}`);
    for (const post of POSTS) if (seesPost(reach, post) !== mayAt(reach, 'read', post)) wrong.push(`seesPost ${post.id} ${JSON.stringify(reach)}`);
  };
  // Every level with every list of spaces, and every sharing with the levels that differ most.
  for (const grant of grants) for (const spaces of [null, [], ['a'], ['b'], ['a', 'b']]) for (const some of [{}, places.at(-1)!]) look({ ...grant, spaces, places: some });
  for (const some of places) for (const grant of [{ may: 'read', without: [] }, { may: 'publish', without: [] }, { may: 'write', without: ['write', 'suggest'] }] as const) for (const spaces of [null, [], ['a']]) look({ ...grant, spaces, places: some });
  expect(wrong.slice(0, 3)).toEqual([]);
});

test('an id that every object has a property by is not thereby shared', () => {
  const reach: Reach = { may: 'publish', without: [], spaces: [], places: {} };
  for (const id of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    expect([id, seesSpace(reach, id), seesPost(reach, { id, space: id }), mayIn(reach, 'read', id), mayAt(reach, 'write', { id, space: id })]).toEqual([id, false, false, false, false]);
  }
});

test('what somebody may do alone, only after asking, or not at all', () => {
  expect([LEVELS, ABILITIES, ASKABLE, LENDS]).toEqual([['read', 'suggest', 'write', 'publish'], ['suggest', 'write', 'publish', 'delete', 'manage'], ['publish', 'delete', 'manage'], ['read', 'suggest', 'write']]);
  const wrong: string[] = [];
  for (const grant of grants) for (const asks of [undefined, null, ...subsets(ASKABLE)]) for (const need of NEEDS) {
    const alone = RANK[grant.may]! >= RANK[need]! && (need === 'read' || !grant.without.includes(need));
    const writes = RANK[grant.may]! >= RANK.write! && !grant.without.includes('write');
    const asked = asks ? asks.includes(need as Ability) : need === 'publish' && writes;
    if (way({ ...grant, asks }, need) !== (alone ? 'do' : asked ? 'ask' : 'no')) wrong.push(`${need} ${JSON.stringify({ ...grant, asks })}`);
  }
  expect(wrong.slice(0, 3)).toEqual([]);
});

test('leave for one thing lets that through, and nothing else', () => {
  const wrong: string[] = [];
  for (const grant of grants) for (const leave of ABILITIES) for (const need of NEEDS) {
    if (may(withLeave(grant, leave), need) !== (need === leave || may(grant, need))) wrong.push(`${leave} ${need} ${JSON.stringify(grant)}`);
  }
  expect(wrong.slice(0, 3)).toEqual([]);
});

test('reading cannot be taken out of a level, and the most somebody may do in a space is said', () => {
  expect(may({ may: 'read', without: ['read' as Ability] }, 'read')).toBe(true);
  const reach: Reach = { may: 'publish', without: [], spaces: ['a'], places: { b: { may: 'suggest', since: '' } } };
  expect(['a', 'b', 'c'].map((space) => levelIn(reach, space))).toEqual(['publish', 'suggest', 'read']);
  expect(levelIn({ ...reach, without: ['publish'] }, 'a')).toBe('write');
});
