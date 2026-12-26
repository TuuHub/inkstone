// What somebody other than the owner may do: an agent, or a person who was let in.

/** `publish` is everything the owner can do, but for who gets in and how. */
export type Permission = 'read' | 'suggest' | 'write' | 'publish';
export const LEVELS: readonly Permission[] = ['read', 'suggest', 'write', 'publish'];
/** What can be taken out of a level by itself. `delete` and `manage` come with `publish`. */
export type Ability = Exclude<Permission, 'read'> | 'delete' | 'manage';
export const ABILITIES: readonly Ability[] = ['suggest', 'write', 'publish', 'delete', 'manage'];

/** What can be done once the owner has said yes to it. In place of writing there are suggestions. */
export const ASKABLE: readonly Ability[] = ['publish', 'delete', 'manage'];

export interface Grant {
  may: Permission;
  without: readonly Ability[];
  /** Of what they may not do by themselves: what they may ask for. Null where nobody has said so. */
  asks?: readonly Ability[] | null;
}
const reaches = (grant: Pick<Grant, 'may'>, level: Permission) => LEVELS.indexOf(grant.may) >= LEVELS.indexOf(level);
/** Whether they may do what takes this level, or this one thing that comes with the highest. */
export const may = (grant: Grant, need: Permission | Ability): boolean =>
  reaches(grant, need === 'delete' || need === 'manage' ? 'publish' : need) && (need === 'read' || !grant.without.includes(need));

/** By itself, after asking the owner, or not at all. */
export type Way = 'do' | 'ask' | 'no';
export const way = (grant: Grant, need: Permission | Ability): Way => {
  if (may(grant, need)) return 'do';
  // Whoever writes can ask for it to go out, unless something else was said.
  const asks = grant.asks ?? (may(grant, 'write') ? ['publish'] : []);
  return asks.some((ability) => ability === need) ? 'ask' : 'no';
};
/** The same, with this one thing let through. */
export const withLeave = <Of extends Grant>(grant: Of, need: Ability): Of =>
  ({ ...grant, may: 'publish', without: ABILITIES.filter((ability) => ability !== need && !may(grant, ability)) });

// --- And where ---------------------------------------------------------------------

/** One space or one post that was shared with somebody, and how far. */
export interface Lent { may: Permission; /** Since when: what a post was before then stays with whoever wrote it. */ since: string; /** They came in by its link, and nobody asked them by name. */ link?: true }
export const LENDS: readonly Permission[] = ['read', 'suggest', 'write'];
/** `spaces`: where the level and what it goes without hold, null for everywhere. `places`: what was shared one by one, by its id. */
export interface Reach extends Grant { spaces: readonly string[] | null; places: Readonly<Record<string, Lent>> }
export type There = { id: string; space: string };

const within = ({ spaces }: Pick<Reach, 'spaces'>, space: string) => spaces === null || spaces.includes(space);
/** Whether they see a space, with all that is in it. */
export const seesSpace = (reach: Pick<Reach, 'spaces' | 'places'>, space: string): boolean => within(reach, space) || Object.hasOwn(reach.places, space);
export const seesPost = (reach: Pick<Reach, 'spaces' | 'places'>, { id, space }: There): boolean => seesSpace(reach, space) || Object.hasOwn(reach.places, id);

const lends = ({ places }: Reach, id: string, need: Permission | Ability) => Object.hasOwn(places, id) && may({ may: places[id]!.may, without: [] }, need);
export const mayIn = (reach: Reach, need: Permission | Ability, space: string): boolean => (within(reach, space) && may(reach, need)) || lends(reach, space, need);
/** The most they may do in a space, by their level or by what was shared of it. */
export const levelIn = (reach: Reach, space: string): Permission => LEVELS.findLast((level) => mayIn(reach, level, space)) ?? 'read';
export const mayAt = (reach: Reach, need: Permission | Ability, { id, space }: There): boolean => mayIn(reach, need, space) || lends(reach, id, need);
/** Whether there is any place where they may. */
export const maySome = (reach: Reach, need: Permission | Ability): boolean =>
  (reach.spaces?.length !== 0 && may(reach, need)) || Object.keys(reach.places).some((id) => lends(reach, id, need));
