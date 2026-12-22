// What somebody other than the owner may do: an agent, or a person who was let in.

/** `publish` is everything the owner can do, but for who gets in and how. */
export type Permission = 'read' | 'suggest' | 'write' | 'publish';
export const LEVELS: readonly Permission[] = ['read', 'suggest', 'write', 'publish'];
/** What can be taken out of a level by itself. `delete` and `manage` come with `publish`. */
export type Ability = Exclude<Permission, 'read'> | 'delete' | 'manage';
export const ABILITIES: readonly Ability[] = ['suggest', 'write', 'publish', 'delete', 'manage'];

export interface Grant { may: Permission; without: readonly Ability[] }
const reaches = (grant: Pick<Grant, 'may'>, level: Permission) => LEVELS.indexOf(grant.may) >= LEVELS.indexOf(level);
/** Whether they may do what takes this level, or this one thing that comes with the highest. */
export const may = (grant: Grant, need: Permission | Ability): boolean =>
  reaches(grant, need === 'delete' || need === 'manage' ? 'publish' : need) && (need === 'read' || !grant.without.includes(need));
