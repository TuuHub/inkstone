// What is there to begin with, all in one place: what somebody has no use for
// is unticked. It is still found by its name, by its key, and a button under More.

import * as React from 'react';

import { isLent } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { BAR } from '../bar.ts';
import { slashItems } from '../editor/Slash.tsx';
import { useSettings, useWorld } from '../library.tsx';
import { ChooseAny, Group, SetRow as Row, SHELF_NAMES, type Any } from '../parts.tsx';
import { prefer, usePrefs } from '../prefs.ts';
import type { Shelf } from '../route.ts';
import { SpaceIcon, spaceName, useSpaces } from '../spaces.tsx';
import { NARROW, useMedia } from '../ui/ui.tsx';
import { RestorePrefs } from './parts.tsx';

const SHELVES: [Exclude<Shelf, 'all'>, Any[2]][] = [['waiting', 'comment'], ['drafts', 'draft'], ['deferred', 'clock'], ['published', 'check'], ['pages', 'file'], ['unlisted', 'hidden'], ['archived', 'archive']];
const nothing = () => {};

/** `left`: what is not there. */
function Pick({ name, options, left, onChange }: { name: string; options: readonly Any[]; left: string[]; onChange: (left: string[]) => void }) {
  return <ChooseAny label={name} long on={Object.fromEntries(options.map(([id]) => [id, !left.includes(id)]))} options={options} onChange={(id, on) => onChange(on ? left.filter((other) => other !== id) : [...left, id])} />;
}

export function Shown() {
  const { hidden, out, more } = usePrefs();
  const narrow = useMedia(NARROW);
  const { host } = useWorld();
  const { music, credits } = useSettings();
  const spaces = useSpaces();
  const side: Any[] = [
    ...spaces.filter(({ id }) => !isLent(id)).map((space): Any => [space.id, spaceName(space), <SpaceIcon space={space} />]),
    ...SHELVES.map(([id, icon], index): Any => [id, SHELF_NAMES[id], icon, index === 0]),
    ['tags', t('Tags'), 'tag', true], ['templates', t('Templates'), 'template'], ['trash', t('Trash'), 'trash'], ['site', t('View site'), 'globe'], ['github', 'GitHub', 'github'],
  ];
  const menu = React.useMemo(() => slashItems({ pickImage: nothing, pickGallery: nothing, board: nothing, credit: nothing, help: nothing }, host.blocks)
    // The help always stays, and those that only come when they are asked for are not there anyway.
    .filter(({ id, rest }) => !rest && id !== 'help' && (id !== 'music' || music) && (id !== 'credit' || credits))
    .map(({ id, label, icon }): Any => [id, label, icon]), [host.blocks, music, credits]);
  return (
    <Group name={t('Sidebar and menus')} tail={<RestorePrefs of={narrow ? ['hidden', 'out'] : ['hidden', 'more', 'out']} />}>
      <Row name={t('Sidebar')} icon="sidebar"><Pick name={t('Sidebar')} options={side} left={hidden} onChange={(left) => prefer({ hidden: left })} /></Row>
      {!narrow && <Row name={t('Top bar')} icon="more"><Pick name={t('Top bar')} options={BAR} left={more} onChange={(left) => prefer({ more: left })} /></Row>}
      <Row name={t('Insert menu')} icon="plus"><Pick name={t('Insert menu')} options={menu} left={out} onChange={(left) => prefer({ out: left })} /></Row>
    </Group>
  );
}
