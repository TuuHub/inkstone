import * as React from 'react';

import { bodyId, langsOf, type Post } from '../shared/model.ts';
import { atWidth } from '../shared/pictures.ts';
import { listed, locale, t } from '../shared/words.ts';
import { newPost, postMenu } from './actions.ts';
import type { Glimpse } from './glimpses.ts';
import { Icon } from './icons.tsx';
import { titleOf, useGlimpses, useNeeds, usePosts, useTags, useWaiting, useWorld } from './library.tsx';
import { AgentMark } from './Marks.tsx';
import { Dot, Head, inShelf, lengthOf, SHELF_NAMES, STATE_NAMES, useStanding } from './parts.tsx';
import { go, Link, SHELVES, shelfPath, type Shelf } from './route.ts';
import { pictureUrl } from './sync/files.ts';
import { openMenu } from './ui/Over.tsx';
import { ago, Button, Menu, Pop } from './ui/ui.tsx';

const inYear = new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric' });
const year = new Intl.DateTimeFormat(locale, { year: 'numeric' });
const groupOf = (post: Post) => (post.live ? year.format(new Date(post.publishedAt!)) : post.archivedAt ? SHELF_NAMES.archived : SHELF_NAMES.drafts);

/** A picture at the end of the row, and nothing at all when it will not open. */
function Cover({ src }: { src: string }) {
  const [bad, setBad] = React.useState<string | null>(null);
  if (bad === src) return null;
  return <img className="entry-cover" src={atWidth(src, 480)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => setBad(src)} />;
}

const Agent = ({ name, children }: { name: string; children: React.ReactNode }) => <span className="entry-state"><AgentMark name={name} />{children}</span>;

function Entry({ post, tags, glimpse }: { post: Post; tags: Map<string, string>; glimpse: Glimpse | undefined }) {
  const world = useWorld();
  const standing = useStanding(post);
  const other = langsOf(post).slice(1).find((lang) => post[`title:${lang}`]);
  const cover = pictureUrl(post.shareImage || glimpse?.picture || '');
  const mine = post.tags.filter((id) => tags.has(id));
  const words = glimpse?.words ?? 0;
  const waiting = useWaiting().get(post.id);
  return (
    <li className="entry" onContextMenu={(event) => openMenu(event, postMenu(world, post), titleOf(post))}>
      <div className="entry-text">
        <h3 className="entry-title">
          <Link to={`/p/${post.id}`} lang={post.lang}>{titleOf(post)}</Link>
          {post.featured && <span className="entry-mark" title={t('Pinned')}><Icon name="pin" size={14} /></span>}
          {post.visibility === 'unlisted' && <span className="entry-mark" title={t('Unlisted')}><Icon name="hidden" size={14} /></span>}
          {other && <span className="entry-other" lang={other}>{post[`title:${other}`]}</span>}
        </h3>
        <p className="entry-opening" lang={post.lang}>{post.excerpt || glimpse?.opening || ''}</p>
        <p className="entry-meta">
          {(standing === 'news' || standing === 'going' || standing === 'trouble') && <span className="entry-state" data-state={standing}><Dot state={standing} />{STATE_NAMES[standing]}</span>}
          {post.asked ? <Agent name={post.asked.by}>{t('{by} asks to publish', { by: post.asked.by })}</Agent>
            : waiting ? <Agent name={waiting}>{t('{by} waits for an answer', { by: waiting })}</Agent>
              : post.unread && <Agent name={post.unread.by[0]!}>{t('{by} made changes', { by: listed(post.unread.by) })}</Agent>}
          <time dateTime={post.live ? post.publishedAt! : post.updatedAt}>{post.live ? inYear.format(new Date(post.publishedAt!)) : ago(post.updatedAt)}</time>
          {mine.length > 0 && <span className="entry-tags">{mine.map((id) => <Link key={id} to={`/tags/${id}`}>{tags.get(id)}</Link>)}</span>}
          {words > 0 && <span>{lengthOf(words, post.lang)}</span>}
        </p>
      </div>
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

export function Posts({ shelf, sideOpen }: { shelf: Shelf; sideOpen: boolean }) {
  const world = useWorld();
  const posts = usePosts();
  const needs = useNeeds();
  const within = (id: Shelf) => (id === 'waiting' ? posts.filter((post) => needs.has(post.id)) : posts.filter((post) => inShelf(id, post)));
  const shown = within(shelf);
  return (
    <>
      <Head sideOpen={sideOpen}>
        {/* The sidebar has these, as long as it is there. */}
        {sideOpen ? <h1 className="head-title">{SHELF_NAMES[shelf]}</h1> : (
          <div className="tabs" role="group" aria-label={t('Posts')}>
            {SHELVES.map((id) => {
              const count = within(id).length;
              if (!count && id !== 'all' && id !== shelf) return null;
              return <button key={id} type="button" aria-pressed={shelf === id} onClick={() => go(shelfPath(id))}>{SHELF_NAMES[id]}<span className="tab-count">{count}</span></button>;
            })}
          </div>
        )}
        <span className="head-space" />
        {!sideOpen && <Button icon="compose" kind="plain" className="head-new" onClick={() => newPost(world)}>{t('New post')}</Button>}
      </Head>
      <div className="scroll">
        {shown.length ? <div className="entries"><Entries posts={shown} /></div> : (
          <div className="blank">
            <p>{t('Nothing here yet')}</p>
            {(shelf === 'all' || shelf === 'drafts') && <Button kind="main" onClick={() => newPost(world)}>{t('New post')}</Button>}
            {!posts.length && <Link to="/settings/import">{t('Import')}</Link>}
          </div>
        )}
      </div>
    </>
  );
}
