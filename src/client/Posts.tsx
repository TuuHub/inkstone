import * as React from 'react';

import { bodyId, langsOf, type Post } from '../shared/model.ts';
import { atWidth } from '../shared/pictures.ts';
import { t } from '../shared/words.ts';
import { newPost } from './actions.ts';
import type { Glimpse } from './glimpses.ts';
import { Icon } from './icons.tsx';
import { titleOf, useGlimpses, usePosts, useTags, useWorld } from './library.tsx';
import { AgentMark } from './Marks.tsx';
import { Dot, Head, STATE_NAMES, useStanding } from './parts.tsx';
import { Link } from './route.ts';
import { pictureUrl } from './sync/files.ts';
import { ago, Button } from './ui/ui.tsx';

const FILTERS = [
  { id: 'all', name: t('All'), keep: (post: Post) => !post.archivedAt },
  { id: 'draft', name: t('Draft'), keep: (post: Post) => !post.archivedAt && !post.live },
  { id: 'live', name: t('Published'), keep: (post: Post) => !post.archivedAt && Boolean(post.live) },
  { id: 'unlisted', name: t('Unlisted'), keep: (post: Post) => !post.archivedAt && post.visibility === 'unlisted' },
  { id: 'archived', name: t('Archive'), keep: (post: Post) => Boolean(post.archivedAt) },
];

const inYear = new Intl.DateTimeFormat('zh', { month: 'long', day: 'numeric' });
const groupOf = (post: Post) => (post.live ? `${new Date(post.publishedAt!).getFullYear()} 年` : post.archivedAt ? t('Archive') : t('Draft'));

/** A picture at the end of the row, and nothing at all when it will not open. */
function Cover({ src }: { src: string }) {
  const [bad, setBad] = React.useState<string | null>(null);
  if (bad === src) return null;
  return <img className="entry-cover" src={atWidth(src, 480)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => setBad(src)} />;
}

function Entry({ post, tags, glimpse }: { post: Post; tags: Map<string, string>; glimpse: Glimpse | undefined }) {
  const standing = useStanding(post);
  const other = langsOf(post).slice(1).find((lang) => post[`title:${lang}`]);
  const cover = pictureUrl(post.shareImage || glimpse?.picture || '');
  const names = post.tags.map((id) => tags.get(id)).filter(Boolean);
  const words = glimpse?.words ?? 0;
  return (
    <li className="entry">
      <div className="entry-text">
        <h3 className="entry-title">
          <Link to={`/p/${post.id}`} lang={post.lang}>{titleOf(post)}</Link>
          {post.featured && <span className="entry-mark" title={t('Pin')}><Icon name="pin" size={14} /></span>}
          {post.visibility === 'unlisted' && <span className="entry-mark" title={t('Unlisted')}><Icon name="hidden" size={14} /></span>}
          {other && <span className="entry-other" lang={other}>{post[`title:${other}`]}</span>}
        </h3>
        <p className="entry-opening" lang={post.lang}>{post.excerpt || glimpse?.opening || ''}</p>
        <p className="entry-meta">
          {(standing === 'news' || standing === 'going' || standing === 'trouble') && <span className="entry-state" data-state={standing}><Dot state={standing} />{STATE_NAMES[standing]}</span>}
          {(post.asked || post.unread) && <span className="entry-state" data-state="agent"><AgentMark name={post.asked?.by ?? post.unread!.by[0]!} />{post.asked ? `${post.asked.by} 请求发布` : `${post.unread!.by.join('、')} 改过`}</span>}
          <time dateTime={post.live ? post.publishedAt! : post.updatedAt}>{post.live ? inYear.format(new Date(post.publishedAt!)) : ago(post.updatedAt)}</time>
          {names.length > 0 && <span className="entry-tags">{names.join('、')}</span>}
          {words > 0 && <span>{words.toLocaleString('zh')} {/^(?:zh|ja)/u.test(post.lang) ? '字' : '词'}</span>}
        </p>
      </div>
      {cover && <Cover src={cover} />}
    </li>
  );
}

export function Posts({ sideOpen }: { sideOpen: boolean }) {
  const world = useWorld();
  const posts = usePosts();
  const tags = useTags();
  const glimpses = useGlimpses();
  const [filter, setFilter] = React.useState('all');
  const names = React.useMemo(() => new Map(tags.map((tag) => [tag.id, tag.name])), [tags]);
  const { keep } = FILTERS.find((entry) => entry.id === filter)!;
  // Drafts first by when they were touched, then what is out by when it came out.
  const shown = posts.filter(keep).sort((a, b) => Number(Boolean(a.live)) - Number(Boolean(b.live))
    || (a.live ? (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') : b.updatedAt.localeCompare(a.updatedAt)));
  const groups = Map.groupBy(shown, groupOf);
  return (
    <>
      <Head sideOpen={sideOpen}>
        <h1 className="head-title">{t('Posts')}</h1>
        <div className="tabs" role="group" aria-label="筛选">
          {FILTERS.map((entry) => {
            const count = posts.filter(entry.keep).length;
            if (!count && entry.id !== 'all' && entry.id !== filter) return null;
            return <button key={entry.id} type="button" aria-pressed={filter === entry.id} onClick={() => setFilter(entry.id)}>{entry.name}<span className="tab-count">{count}</span></button>;
          })}
        </div>
        <span className="head-space" />
        <Button icon="compose" kind="plain" className="head-new" onClick={() => newPost(world)}>{t('New post')}</Button>
      </Head>
      <div className="scroll">
        {shown.length ? (
          <div className="entries">
            {[...groups].map(([name, list]) => (
              <section key={name}>
                <h2>{name}</h2>
                <ul>{list.map((post) => <Entry key={post.id} post={post} tags={names} glimpse={glimpses[bodyId(post, post.lang)]} />)}</ul>
              </section>
            ))}
          </div>
        ) : (
          <div className="blank">
            <p>{t('No posts yet')}</p>
            <Button kind="main" onClick={() => newPost(world)}>{t('New post')}</Button>
            <Link to="/settings">{t('Import')}</Link>
          </div>
        )}
      </div>
    </>
  );
}
