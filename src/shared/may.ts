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
