import * as React from 'react';

import { bodyId, type Post } from '../shared/model.ts';
import { atWidth } from '../shared/pictures.ts';
import { listed, locale, t } from '../shared/words.ts';
import { newPost, postMenu } from './actions.ts';
import type { Glimpse } from './glimpses.ts';
import { Icon } from './icons.tsx';
import { allows, titleOf, useGlimpses, useNeeds, usePosts, useTags, useWaiting, useWorld } from './library.tsx';
import { AgentMark } from './Marks.tsx';
import { Dot, Head, inShelf, SHELF_NAMES, STATE_NAMES, useStanding } from './parts.tsx';
import { go, Link, shelfPath, type Shelf } from './route.ts';
import { KEYS, rowKeys } from './shortcuts.ts';
import { drag, shelvesOf, spaceName, useSpaces } from './spaces.tsx';
import { pictureUrl } from './sync/files.ts';
import { openMenu } from './ui/Over.tsx';
import { Ink } from './ui/Ink.tsx';
import { Button, Menu, moment, Pop } from './ui/ui.tsx';

const inMonth = new Intl.DateTimeFormat(locale, { month: 'short' });
const EMPTY: Partial<Record<Shelf, string>> = { all: t('Blank paper'), drafts: t('No drafts'), published: t('Nothing published yet') };
const year = new Intl.DateTimeFormat(locale, { year: 'numeric' });
const groupOf = (post: Post) => (post.live ? year.format(new Date(post.publishedAt!)) : post.archivedAt ? SHELF_NAMES.archived : SHELF_NAMES.drafts);

/** Its picture, or nothing at all when it will not open. */
function Cover({ src }: { src: string }) {
  const [bad, setBad] = React.useState<string | null>(null);
  if (bad === src) return null;
  return <img className="entry-cover" src={atWidth(src, 480)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => setBad(src)} />;
}

const Agent = ({ children, ...by }: { name: string; guest?: boolean; children: React.ReactNode }) => <span className="entry-state"><AgentMark {...by} />{children}</span>;

function Entry({ post, tags, glimpse }: { post: Post; tags: Map<string, string>; glimpse: Glimpse | undefined }) {
  const world = useWorld();
  const standing = useStanding(post);
  const cover = pictureUrl(post.shareImage || glimpse?.picture || '');
  const mine = post.tags.filter((id) => tags.has(id));
  const waiting = useWaiting().get(post.id);
  const date = post.live ? post.publishedAt! : post.updatedAt;
  return (
    <li className="entry" draggable onDragStart={(event) => drag(event, post)} {...rowKeys(() => postMenu(world, post), titleOf(post))} onContextMenu={(event) => openMenu(event, postMenu(world, post), titleOf(post))}>
      <time className="entry-date" dateTime={date} title={moment(date)}><b>{new Date(date).getDate()}</b><span>{inMonth.format(new Date(date))}</span></time>
      <div className="entry-text">
        <h3 className="entry-title">
          <Link to={`/p/${post.id}`} lang={post.lang}>{titleOf(post)}</Link>
          {post.featured && <span className="entry-mark" title={t('Pinned')}><Icon name="pin" size={14} /></span>}
          {post.visibility === 'unlisted' && <span className="entry-mark" title={t('Unlisted')}><Icon name="hidden" size={14} /></span>}
          {(standing === 'news' || standing === 'going' || standing === 'trouble') && <span className="entry-state" data-state={standing}><Dot state={standing} />{STATE_NAMES[standing]}</span>}
          {post.asked ? <Agent name={post.asked.by}>{t('{by} asks to publish', { by: post.asked.by })}</Agent>
            : waiting ? <Agent {...waiting}>{t('{by} waits for an answer', { by: waiting.name })}</Agent>
              : post.unread && <Agent name={post.unread.by[0]!}>{t('{by} made changes', { by: listed(post.unread.by) })}</Agent>}
        </h3>
        <p className="entry-opening" lang={post.lang}>{post.excerpt || glimpse?.opening || ''}</p>
      </div>
      <span className="entry-tags">{mine.map((id) => <Link key={id} to={`/tags/${id}`}>{tags.get(id)}</Link>)}</span>
      {cover && <Cover src={cover} />}
      <span className="entry-more">
        <Pop label={titleOf(post)} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
          {(close) => <Menu items={postMenu(world, post)} onDone={close} />}
        </Pop>
      </span>
    </li>
  );
}

/** Posts one under the other, by year once they are out. */
export function Entries({ posts }: { posts: Post[] }) {
  const tags = useTags();
  const glimpses = useGlimpses();
  const names = React.useMemo(() => new Map(tags.map((tag) => [tag.id, tag.name])), [tags]);
  const dateOf = (post: Post) => (post.live ? post.publishedAt! : post.updatedAt);
  // What is still being written first, then what is out by when it came out.
  const rank = (post: Post) => (post.archivedAt ? 2 : post.live ? 1 : 0);
  const sorted = posts.toSorted((a, b) => rank(a) - rank(b) || dateOf(b).localeCompare(dateOf(a)));
  const groups = Map.groupBy(sorted, groupOf);
  return (
    <>
      {[...groups].map(([name, list]) => (
        <section key={name}>
          {(groups.size > 1 || list[0]!.live) && <h2>{name}</h2>}
          <ul>{list.map((post) => <Entry key={post.id} post={post} tags={names} glimpse={glimpses[bodyId(post, post.lang)]} />)}</ul>
        </section>
      ))}
    </>
  );
}

export function Posts({ space: at, shelf, sideOpen }: { space: string; shelf: Shelf; sideOpen: boolean }) {
  const world = useWorld();
  const space = useSpaces().find(({ id }) => id === at);
  const all = usePosts();
  const posts = all.filter((post) => post.space === at);
  const needs = useNeeds();
  const within = (id: Shelf) => (id === 'waiting' ? posts.filter((post) => needs.has(post.id)) : posts.filter((post) => inShelf(id, post)));
  const shown = within(shelf);
  const notes = space?.kind === 'notes';
  const name = notes ? spaceName(space) : SHELF_NAMES.all;
  const writes = allows(world, 'write');
  const begin = () => newPost(world, { space: at });
  if (!space) return <><Head sideOpen={sideOpen}>{null}</Head>{world.sync.status !== 'starting' && <div className="blank"><p>{t('Nothing here yet')}</p></div>}</>;
  return (
    <>
      <Head sideOpen={sideOpen}>
        {/* The sidebar has these, as long as it is there. */}
        {sideOpen ? <h1 className="head-title">{shelf === 'all' ? name : SHELF_NAMES[shelf]}</h1> : (
          <div className="tabs" role="group" aria-label={spaceName(space)}>
            {(['all', ...shelvesOf(space.kind)] as Shelf[]).map((id) => {
              const count = within(id).length;
              if (!count && id !== 'all' && id !== shelf) return null;
              return <button key={id} type="button" aria-pressed={shelf === id} onClick={() => go(shelfPath(id, at))}>{id === 'all' ? name : SHELF_NAMES[id]}<span className="tab-count">{count}</span></button>;
            })}
          </div>
        )}
        <span className="head-space" />
        {!sideOpen && writes && <Button icon="compose" kind="plain" shortcut={KEYS.create} className="head-new" onClick={begin}>{notes ? t('New note') : t('New post')}</Button>}
      </Head>
      <div className="scroll">
        {shown.length ? <div className="entries"><Entries posts={shown} /></div> : (
          <div className="blank blank-ink">
            <Ink />
            <h2>{notes ? t('No notes yet') : EMPTY[shelf] ?? t('Nothing here yet')}</h2>
            {writes && (shelf === 'all' || shelf === 'drafts') && <Button kind="main" onClick={begin}>{notes ? t('New note') : t('New post')}</Button>}
            {!notes && writes && !posts.length && <Link to="/settings/transfer">{t('Import')}</Link>}
          </div>
        )}
      </div>
    </>
  );
}
