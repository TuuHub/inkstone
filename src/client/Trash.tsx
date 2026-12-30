// What was deleted and can still be had back: names, and nothing that is in
// them. The sidebar leads here only while there is something.

import * as React from 'react';

import { TRASH_DAYS } from '#core/shared/model.ts';
import type { Thrown } from '#core/shared/protocol.ts';
import { sentence, t, titled } from '#core/shared/words.ts';
import { api } from './api.ts';
import { Head, useLarge } from './Head.tsx';
import { allows, nameOf, useSpaces, useStatus, useWorld } from './library.tsx';
import { warn } from './log.ts';
import { go, to } from './route.ts';
import { rowKeys } from './shortcuts.ts';
import { SpaceIcon } from './spaces.tsx';
import { openMenu, sureForGood } from '#ui/Over.tsx';
import { NARROW, useMedia, ago, Button, moment, say, type MenuItem } from './ui/ui.tsx';

const NONE: Thrown[] = [];
export function useTrash(): Thrown[] {
  const { sync, guest } = useWorld();
  const trash = React.useSyncExternalStore(sync.subscribe, () => sync.trash);
  return guest ? NONE : trash;
}

const nameIn = ({ title }: Thrown) => title.trim() || t('Untitled');
const failed = () => say(t('Failed, try again'), { bad: true });
const restore = ({ id }: Thrown) => api.bringBack(id).then(() => say(t('Restored'), { action: { label: t('Open'), run: () => go(to.post(id)) } }), failed);
const deleteForGood = async (one: Thrown) => {
  if (await sureForGood(t('Delete {title} for good?', { title: titled(nameIn(one)) }), t('Delete'), one.along ? t('With {n} page under it|With {n} pages under it', { n: one.along }) : undefined)) await api.forget(one.id).catch(failed);
};

export function Trash({ sideOpen }: { sideOpen: boolean }) {
  const world = useWorld();
  const narrow = useMedia(NARROW);
  const trash = useTrash();
  const known = React.useSyncExternalStore(world.sync.subscribe, () => world.sync.trashKnown);
  const spaces = useSpaces();
  const offline = useStatus() === 'offline';
  const clears = (one: Thrown) => allows(world, 'delete', one.space);
  const items = (one: Thrown): MenuItem[] => [
    { id: 'back', label: t('Restore'), icon: 'undo', disabled: offline, run: () => void restore(one) },
    ...(clears(one) ? [{ id: 'delete', label: t('Delete for good'), icon: 'trash', danger: true, apart: true, disabled: offline, run: () => void deleteForGood(one) }] satisfies MenuItem[] : []),
  ];
  const [middle, large] = useLarge(t('Trash'));
  const empty = async () => {
    const all = trash.filter(clears);
    if (await sureForGood(t('Empty the trash?'), t('Empty'), t('{n} is deleted for good|{n} are deleted for good', { n: all.reduce((sum, { along }) => sum + along + 1, 0) }))) await api.emptyTrash().catch(failed);
  };
  return (
    <>
      <Head sideOpen={sideOpen} middle={middle} end={trash.some(clears) && <Button kind="plain" disabled={offline} onClick={() => void empty()}>{t('Empty')}</Button>}>
        {!narrow && <h1 className="head-title">{t('Trash')}</h1>}
      </Head>
      <div className="scroll">
        {narrow && <h1 ref={large} className="shelf">{t('Trash')}</h1>}
        {trash.length === 0 ? <div className="blank"><p>{known ? t('Trash is empty') : offline ? t('Offline') : null}</p></div> : (
          <ul className="tag-list trash-list">
            {trash.map((one) => {
              const space = spaces.find(({ id }) => id === one.space);
              return (
                <li key={one.id} {...rowKeys(() => items(one), nameIn(one))} onContextMenu={(event) => openMenu(event, items(one), nameIn(one))}>
                  {space && <SpaceIcon space={space} />}
                  <div className="trash-what">
                    <b>{nameIn(one)}</b>
                    <small data-tip={moment(one.at)}>{sentence([one.along ? t('With {n} page under it|With {n} pages under it', { n: one.along }) : '', nameOf(world, one.by), ago(one.at).replaceAll(' ', '\u00a0')])}</small>
                  </div>
                  {clears(one) && <Button icon="trash" label={t('Delete for good')} disabled={offline} onClick={() => void deleteForGood(one)} />}
                  <Button kind="plain" disabled={offline} onClick={() => void restore(one)}>{t('Restore')}</Button>
                </li>
              );
            })}
            <li className="trash-days">{t('Kept for {n} days', { n: TRASH_DAYS })}</li>
          </ul>
        )}
      </div>
    </>
  );
}

/** At the address of a post that is not here: where it went, if that is known. */
export function NoPost({ id }: { id: string }) {
  const thrown = useTrash().find((one) => one.id === id);
  const offline = useStatus() === 'offline';
  React.useEffect(() => warn('no such post', id), [id]);
  if (!thrown) return <div className="blank" data-late=""><p>{t('No such post')}</p><Button kind="plain" onClick={() => go(to.shelf())}>{t('All posts')}</Button></div>;
  return (
    <div className="blank" data-late="">
      <p>{t('{title} is in the trash', { title: titled(nameIn(thrown)) })}</p>
      <Button kind="plain" disabled={offline} onClick={() => void api.bringBack(id).catch(failed)}>{t('Restore')}</Button>
    </div>
  );
}
