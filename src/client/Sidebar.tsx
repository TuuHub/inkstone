
import type { Post } from '../shared/model.ts';
import { t } from '../shared/words.ts';
import { newPost } from './actions.ts';
import { useShell } from './App.tsx';
import { Icon } from './icons.tsx';
import { titleOf, usePosts, useSettings, useStatus, useWorld } from './library.tsx';
import { AgentMark, Logo } from './Marks.tsx';
import { Dot, useStanding } from './parts.tsx';
import { go, Link, useRoute } from './route.ts';
import { Button } from './ui/ui.tsx';

const SHOWN = 15;

function Row({ post, current }: { post: Post; current: boolean }) {
  // One mark at most, and only for what is out of the ordinary: the list has the rest.
  const standing = useStanding(post);
  return (
    <li>
      <Link to={`/p/${post.id}`} className="side-row" aria-current={current ? 'page' : undefined}>
        <span className="row-label">{titleOf(post)}</span>
        {post.unread || post.asked
          ? <span className="side-mark" title={post.asked ? `${post.asked.by} 请求发布` : `${post.unread!.by.join('、')} 改过`}><AgentMark name={post.asked?.by ?? post.unread!.by[0]!} /></span>
          : standing !== 'draft' && standing !== 'live' ? <Dot state={standing} />
            : post.visibility === 'unlisted' ? <span className="side-mark" title={t('Unlisted')}><Icon name="hidden" size={12} /></span> : null}
      </Link>
    </li>
  );
}

// Saving is a matter of course. Only what is not as it should be is said.
const STATUS = { starting: '', offline: t('Offline'), sending: '', synced: '', 'signed-out': t('Signed out') };

export function Sidebar({ onHide }: { onHide: () => void }) {
  const world = useWorld();
  const { openCommand } = useShell();
  const route = useRoute();
  const posts = usePosts();
  const settings = useSettings();
  const status = useStatus();
  const here = route.page === 'post' ? route.id : null;
  const drafts = posts.filter((post) => !post.live && !post.archivedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const live = posts.filter((post) => post.live && !post.archivedAt).sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));

  const section = (name: string, list: Post[]) => list.length > 0 && (
    <section>
      <h2>{name}</h2>
      <ul>{list.slice(0, SHOWN).map((post) => <Row key={post.id} post={post} current={post.id === here} />)}</ul>
      {list.length > SHOWN && <Link to="/" className="side-row side-more">还有 {list.length - SHOWN} 篇</Link>}
    </section>
  );

  return (
    <nav aria-label={t('Posts')}>
      <div className="side-top">
        <Link to="/" className="side-name"><Logo of={settings} /><span>{settings.name}</span></Link>
        <Button icon="search" label={t('Search')} shortcut="⌘K" onClick={openCommand} />
        <Button icon="compose" label={t('New post')} onClick={() => newPost(world)} />
      </div>
      <div className="side-scroll">
        <ul>
          <li><Link to="/" className="side-row" aria-current={route.page === 'posts' ? 'page' : undefined}><Icon name="posts" /><span className="row-label">{t('All posts')}</span></Link></li>
          <li><Link to="/tags" className="side-row" aria-current={route.page === 'tags' ? 'page' : undefined}><Icon name="tag" /><span className="row-label">{t('Tags')}</span></Link></li>
        </ul>
        {section(t('Draft'), drafts)}
        {section(t('Published'), live)}
      </div>
      <div className="side-foot">
        <span className="side-status" data-status={status} role="status">{STATUS[status]}</span>
        <Button icon="gear" label={t('Settings')} onClick={() => go('/settings')} />
        <Button icon="sidebar" label={t('Hide sidebar')} shortcut={'⌘\\'} onClick={onHide} />
      </div>
    </nav>
  );
}
