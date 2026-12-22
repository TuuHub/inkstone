import * as React from 'react';

import { bodyId, type Post } from '../shared/model.ts';
import { atWidth } from '../shared/pictures.ts';
import { newPost } from './actions.ts';
import type { Glimpse } from './glimpses.ts';
import { Icon } from './icons.tsx';
import { titleOf, useGlimpses, usePosts, useTags, useWorld } from './library.tsx';
import { Dot, Head, STATE_NAMES, useStanding } from './parts.tsx';
import { Link } from './route.ts';
import { pictureUrl } from './sync/files.ts';
import { ago, Button } from './ui/ui.tsx';

const FILTERS = [
  { id: 'all', name: '全部', keep: (post: Post) => !post.archivedAt },
  { id: 'draft', name: '草稿', keep: (post: Post) => !post.archivedAt && !post.live },
  { id: 'live', name: '已发布', keep: (post: Post) => !post.archivedAt && Boolean(post.live) },
  { id: 'unlisted', name: '不公开', keep: (post: Post) => !post.archivedAt && post.visibility === 'unlisted' },
  { id: 'archived', name: '归档', keep: (post: Post) => Boolean(post.archivedAt) },
];

const inYear = new Intl.DateTimeFormat('zh', { month: 'long', day: 'numeric' });
const groupOf = (post: Post) => (post.live ? `${new Date(post.publishedAt!).getFullYear()} 年` : post.archivedAt ? '归档' : '草稿');

/** A picture at the end of the row, and nothing at all when it will not open. */
function Cover({ src }: { src: string }) {
  const [bad, setBad] = React.useState<string | null>(null);
  if (bad === src) return null;
  return <img className="entry-cover" src={atWidth(src, 480)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => setBad(src)} />;
}

function Entry({ post, tags, glimpse }: { post: Post; tags: Map<string, string>; glimpse: Glimpse | undefined }) {
  const { library } = useWorld();
  const standing = useStanding(post);
  const other = library.languages.find((lang) => lang !== post.lang && post[`title:${lang}`]);
  const cover = pictureUrl(post.shareImage || glimpse?.picture || '');
  const names = post.tags.map((id) => tags.get(id)).filter(Boolean);
  const words = glimpse?.words ?? 0;
  return (
    <li className="entry">
      <div className="entry-text">
        <h3 className="entry-title">
          <Link to={`/p/${post.id}`} lang={post.lang}>{titleOf(post)}</Link>
          {post.featured && <span className="entry-mark" title="置顶"><Icon name="pin" size={14} /></span>}
          {post.visibility === 'unlisted' && <span className="entry-mark" title="不公开"><Icon name="hidden" size={14} /></span>}
          {other && <span className="entry-other" lang={other}>{post[`title:${other}`]}</span>}
        </h3>
        <p className="entry-opening" lang={post.lang}>{post.excerpt || glimpse?.opening || (glimpse && !words ? '还没写正文' : '')}</p>
        <p className="entry-meta">
          {(standing === 'news' || standing === 'going' || standing === 'trouble') && <span className="entry-state" data-state={standing}><Dot state={standing} />{STATE_NAMES[standing]}</span>}
          {(post.asked || post.unread) && <span className="entry-state" data-state="agent"><Icon name="spark" size={14} />{post.asked ? `${post.asked.by} 请你发布` : `${post.unread!.by.join('、')} 改过，等你看`}</span>}
          <time dateTime={post.live ? post.publishedAt! : post.updatedAt}>{post.live ? inYear.format(new Date(post.publishedAt!)) : `${ago(post.updatedAt)}改过`}</time>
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
        <h1 className="head-title">文章</h1>
        <div className="tabs" role="group" aria-label="看哪些">
          {FILTERS.map((entry) => {
            const count = posts.filter(entry.keep).length;
            if (!count && entry.id !== 'all' && entry.id !== filter) return null;
            return <button key={entry.id} type="button" aria-pressed={filter === entry.id} onClick={() => setFilter(entry.id)}>{entry.name}<span className="tab-count">{count}</span></button>;
          })}
        </div>
        <span className="head-space" />
        <Button icon="compose" kind="plain" className="head-new" onClick={() => newPost(world)}>新文章</Button>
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
            <p>这里还没有文章</p>
            <Button kind="main" onClick={() => newPost(world)}>写第一篇</Button>
            <Link to="/settings">或者从 Ghost 导入</Link>
          </div>
        )}
      </div>
    </>
  );
}
