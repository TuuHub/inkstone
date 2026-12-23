// What a space is like: whether it goes out, how it is sorted, whether its
// drafts say how far along they are, and what is written there begins as. All of
// it in one place and one press away. It can change at any time, and nothing is
// published or lost by it.

import { hasSteps, isByHand, MAIN, type Space } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { openConventions, pageOf } from './conventions.tsx';
import { titleOf, useWorld } from './library.tsx';
import { go, to } from './route.ts';
import { overSpace, SpaceIcon, spaceName } from './spaces.tsx';
import { beginsAs, iconOf, templatesOf, titleIn } from './templates.ts';
import { Button, Choose, Dialog, Icon, SetRow, SwitchRow } from './ui/ui.tsx';

export const [setSpace, useManner] = overSpace();
export function Manner() {
  const space = useManner();
  return space ? <SpaceSettings key={space.id} space={space} onClose={() => setSpace(null)} /> : null;
}

function SpaceSettings({ space, onClose }: { space: Space; onClose: () => void }) {
  const world = useWorld();
  const { sync } = world;
  const set = (change: Partial<Space>) => sync.update('space', space.id, change);
  const out = space.kind === 'site';
  const live = sync.posts.filter((post) => post.space === space.id && post.live).length;
  const page = pageOf(sync.posts, space);
  return (
    <Dialog onClose={onClose} className="dialog-set" label={t('Settings')}>
      <header>
        <h2><SpaceIcon space={space} />{spaceName(space)}</h2>
        {out && <Button kind="plain" onClick={() => { onClose(); go(to.settings('site', space.id === MAIN ? undefined : space.id)); }}>{t('Site settings')}</Button>}
      </header>
      {space.id !== MAIN && (live
        ? <SetRow name={t('Publish to site')}><span className="set-aside">{t('{n} published', { n: live })}</span></SetRow>
        : <SwitchRow name={t('Publish to site')} on={out} onChange={(on) => set({ kind: on ? 'site' : 'notes' })} />)}
      <SwitchRow name={t('Manual order')} on={isByHand(space)} onChange={(on) => set({ sort: on ? 'hand' : 'date' })} />
      <SwitchRow name={t('Writing status')} on={hasSteps(space)} onChange={(steps) => set({ steps })} />
      <SetRow name={t('Start from template')}>
        <Choose
          label={t('Start from template')}
          value={beginsAs(world, space.id)?.id ?? ''}
          options={[['', t('None@sheet')], ...templatesOf(world).map((template) => [template.id, titleIn(template), <Icon name={iconOf(template)} />] as const)]}
          onChange={(begins) => set({ begins })}
        />
      </SetRow>
      <button type="button" className="set-row" onClick={() => { onClose(); openConventions(world, space); }}>
        <span>{t('Writing conventions')}</span>
        <div>{page && <span className="set-aside">{titleOf(page)}</span>}<Icon name="right" small /></div>
      </button>
    </Dialog>
  );
}
