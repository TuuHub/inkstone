// What takes the room, by space and by post, and what can be done about it.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { sizeOf } from '#core/shared/attachments.ts';
import type { Sum, Use } from '#core/shared/usage.ts';
import { sentence, t } from '#core/shared/words.ts';
import { answers, ask, askAgain, heard } from '../answers.ts';
import { api } from '../api.ts';
import { Icon, type IconName } from '#ui/icons.tsx';
import { titleOf, usePosts, useWorld } from '../library.tsx';
import { Group, NoAnswer, SetRow as Row } from '../parts.tsx';
import { go, Link, to } from '../route.ts';
import { SpaceIcon, spaceName, useSpaces } from '../spaces.tsx';
import { sure, sureForGood } from '#ui/Over.tsx';
import { Button, Menu, Pop, say, Unfold } from '../ui/ui.tsx';
import { failed } from './parts.tsx';
import { KINDS } from './Storage.tsx';

/** So many posts of a space are shown at first. */
const FIRST = 8;
const many = (n: number) => t('{n} file|{n} files', { n });
const inShort = ({ files, bytes }: Sum) => sentence([many(files), sizeOf(bytes)]);

function Free({ use: { advice, trash } }: { use: Use }) {
  const { library: { owner } } = useWorld();
  const { data: storage } = useQuery(ask.storage);
  const posts = usePosts();
  const [busy, setBusy] = React.useState(false);
  const under = storage?.leaning ?? null;
  const was = React.useRef(under);
  React.useEffect(() => {
    if (was.current && storage && !under) {
      say(storage.saved ? t('Freed {size}', { size: sizeOf(storage.saved) }) : t('These pictures cannot get any smaller'));
      askAgain(ask.usage);
    }
    was.current = under;
  }, [storage, under]);
  const clear = async () => {
    const { files } = advice.unused;
    if (!await sureForGood(t('Delete {n} unused file?|Delete {n} unused files?', { n: files }), t('Delete'), t('No post or version uses them. Links to them from elsewhere will stop working, and they cannot be restored'))) return;
    setBusy(true);
    try {
      const gone = await api.clearUnused();
      say(t('Freed {size}', { size: sizeOf(gone.bytes) }));
      await Promise.all([answers.invalidateQueries(ask.usage), answers.invalidateQueries(ask.storage)]);
    } catch { failed(); }
    setBusy(false);
  };
  const shrink = async () => {
    const { files } = advice.pictures;
    if (!await sure(t('Compress {n} picture?|Compress {n} pictures?', { n: files }), t('Compress'), t('Smaller pictures replace the originals, which are not kept'), undefined, 'main')) return;
    await api.shrinkPictures().then((next) => heard(ask.storage, next), failed);
  };
  const large = advice.large.flatMap((one) => { const post = posts.find(({ id }) => id === one.post); return post ? [{ ...one, post }] : []; });
  const rows = [
    (under || advice.pictures.files > 0) && (
      <Row key="pictures" name={t('Large pictures')} icon="image">
        <span className="set-aside">{under ? t('Compressing {done}/{of}', { done: under.done, of: under.of }) : inShort(advice.pictures)}</span>
        {!under && <Button kind="plain" disabled={Boolean(storage?.moving) || busy} onClick={() => void shrink()}>{t('Compress')}</Button>}
      </Row>
    ),
    advice.unused.files > 0 && owner && (
      <Row key="unused" name={t('Unused files')} icon="file">
        <span className="set-aside">{inShort(advice.unused)}</span>
        <Button kind="plain" disabled={busy || Boolean(under || storage?.moving)} onClick={() => void clear()}>{t('Delete')}</Button>
      </Row>
    ),
    large.length > 0 && (
      <Row key="large" name={t('Large videos and audio')} icon="video">
        <span className="set-aside">{inShort({ files: large.length, bytes: large.reduce((sum, { bytes }) => sum + bytes, 0) })}</span>
        <Pop label={t('Large videos and audio')} placement="bottom-end" button={(props) => <Button kind="plain" {...props}>{t('Show')}</Button>}>
          {(close) => <Menu onDone={close} items={large.slice(0, 12).map(({ post, kind, bytes }, index) => ({ id: String(index), label: titleOf(post), icon: kind === 'audio' ? 'audio' : kind === 'video' ? 'video' : 'file', hint: sizeOf(bytes), run: () => go(to.post(post.id)) }))} />}
        </Pop>
      </Row>
    ),
    trash.files > 0 && (
      <Row key="trash" name={t('Trash')} icon="trash">
        <span className="set-aside">{inShort(trash)}</span>
        <Button kind="plain" onClick={() => go(to.trash())}>{t('Show')}</Button>
      </Row>
    ),
  ].filter(Boolean);
  return rows.length > 0 && <Group name={t('Free up space')}>{rows}</Group>;
}

/** What the files of a post are, the most of it first. */
function made({ kinds, past, files }: Use['spaces'][number]['posts'][number]): string {
  const parts = [...KINDS.map(([kind, name]): [string, number] => [name, kinds[kind] ?? 0]), [t('Version history'), past] as [string, number]].filter(([, bytes]) => bytes > 0).sort(([, a], [, b]) => b - a);
  return parts.length === 1 ? sentence([parts[0]![0], many(files)]) : sentence(parts.map(([name, bytes]) => `${name} ${sizeOf(bytes)}`));
}

function Room({ of: { id, bytes, posts: uses } }: { of: Use['spaces'][number] }) {
  const space = useSpaces().find((one) => one.id === id);
  const posts = usePosts();
  const [open, setOpen] = React.useState(false);
  const [all, setAll] = React.useState(false);
  const inside = React.useId();
  const known = React.useMemo(() => new Map(posts.map((post) => [post.id, post])), [posts]);
  if (!space) return null;
  const shown = uses.filter((use) => known.has(use.id));
  return (
    <div className="use-room">
      <button type="button" className="set-row" aria-expanded={open} aria-controls={inside} onClick={() => setOpen(!open)}>
        <SpaceIcon space={space} />
        <span className="set-long">{spaceName(space)}</span>
        <span className="set-aside use-size">{sizeOf(bytes)}</span>
        <Icon name="down" small />
      </button>
      <Unfold open={open}>
        <div id={inside} className="set-fold">
          {(all ? shown : shown.slice(0, FIRST)).map((use) => {
            const post = known.get(use.id)!;
            return (
              <Link key={use.id} to={to.post(use.id)} className="set-row set-tall use">
                <span className="set-who"><b lang={post.lang}>{titleOf(post)}</b><small>{made(use)}</small></span>
                <span className="set-aside use-size">{sizeOf(use.bytes)}</span>
              </Link>
            );
          })}
          {!all && shown.length > FIRST && <div className="set-row use"><Button kind="plain" onClick={() => setAll(true)}>{t('All {n} posts', { n: shown.length })}</Button></div>}
        </div>
      </Unfold>
    </div>
  );
}

export function Usage() {
  const asked = useQuery(ask.usage);
  const use = asked.data;
  if (!use) return <NoAnswer to={asked} />;
  const others: [string, IconName, Sum][] = [[t('Icons, avatars and others'), 'user', use.rest], [t('Trash'), 'trash', use.trash], [t('Unused files'), 'file', use.unused]];
  return (
    <>
      <Free use={use} />
      {(use.spaces.length > 0 || others.some(([, , { files }]) => files > 0)) && (
        <Group name={t('Space used')}>
          {use.spaces.map((space) => <Room key={space.id} of={space} />)}
          {others.map(([name, icon, sum]) => sum.files > 0 && <Row key={name} name={name} icon={icon}><span className="set-aside">{sizeOf(sum.bytes)}</span></Row>)}
        </Group>
      )}
    </>
  );
}
