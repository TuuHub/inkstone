// What an agent may do, taken apart so that each thing can be switched by itself.
// The server keeps the highest level it needs and what was taken out of that.

import { ABILITIES, LEVELS, type Ability, type Permission } from '#core/shared/may.ts';
import type { Agent } from './api.ts';

export { ABILITIES };
const levelOf = (ability: Ability): Permission => (ability === 'delete' || ability === 'manage' ? 'publish' : ability);
const within = (ability: Ability, may: Permission) => LEVELS.indexOf(levelOf(ability)) <= LEVELS.indexOf(may);

type Leave = Pick<Agent, 'may' | 'without'>;

export const abilitiesOf = ({ may, without }: Leave): Ability[] => ABILITIES.filter((ability) => within(ability, may) && !without.includes(ability));

export function leaveFor(abilities: readonly Ability[]): Leave {
  const may = LEVELS.findLast((level) => abilities.some((ability) => levelOf(ability) === level)) ?? 'read';
  return { may, without: ABILITIES.filter((ability) => within(ability, may) && !abilities.includes(ability)) };
}

export const flip = (leave: Leave, ability: Ability): Leave => {
  const on = abilitiesOf(leave);
  return leaveFor(on.includes(ability) ? on.filter((other) => other !== ability) : [...on, ability]);
};
