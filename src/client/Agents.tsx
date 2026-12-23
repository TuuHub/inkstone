// What an agent, or somebody who writes here, may do: each thing with a switch.

import { t } from '#core/shared/words.ts';
import { abilitiesOf, flip } from './abilities.ts';
import type { Ability, Agent } from './api.ts';
import { Switch } from './ui/ui.tsx';

/** What can be switched, and what comes with it. */
const PARTS: [Ability, string, string][] = [
  ['suggest', t('Comment@ability'), t('Comments and suggested edits')],
  ['write', t('Write@ability'), t('New posts, texts and details')],
  ['publish', t('Publish'), t('Publish, unpublish, share by link')],
  ['delete', t('Delete'), t('Posts, tags, spaces, blocks')],
  ['manage', t('Manage@ability'), t('Spaces, connection, storage, settings')],
];

/** Each of them with a switch of its own. */
export function Abilities({ grant, says = {}, onChange }: { grant: Pick<Agent, 'may' | 'without'>; says?: Partial<Record<Ability, string>>; onChange: (leave: Pick<Agent, 'may' | 'without'>) => void }) {
  const on = abilitiesOf(grant);
  return (
    <ul>
      <li><span>{t('Read@ability')}</span><span>{t('Posts, comments, versions')}</span><span className="agent-always">{t('Always')}</span></li>
      {PARTS.map(([ability, name, covers]) => (
        <li key={ability}>
          <span>{name}</span><span>{says[ability] ?? covers}</span>
          <Switch label={name} on={on.includes(ability)} onChange={() => onChange(flip(grant, ability))} />
        </li>
      ))}
    </ul>
  );
}
