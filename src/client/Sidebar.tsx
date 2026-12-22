
import type { Post } from '../shared/model.ts';
import { newPost } from './actions.ts';
import { useShell } from './App.tsx';
import { Icon } from './icons.tsx';
import { titleOf, usePosts, useStatus, useWorld } from './library.tsx';
import { PostDot } from './parts.tsx';
import { Link, useRoute } from './route.ts';
import { Button, keys } from './ui/ui.tsx';

const SHOWN = 15;

function Row({ post, current }: { post: Post; current: boolean }) {
  return (
    <li>
      <Link to={`/p/${post.id}`} className="side-row" aria-current={current ? 'page' : undefined}>
        <PostDot post={post} />
        <span className="row-label">{titleOf(post)}</span>
        {post.unread || post.asked
          ? <span className="side-agent" title={post.asked ? `${post.asked.by} 请你发布` : `${post.unread!.by.join('、')} 改过`}><Icon name="spark" size={12} /></span>
          : post.visibility === 'unlisted' ? <span className="side-mark" title="不公开"><Icon name="hidden" size={12} /></span>
            : post.featured ? <span className="side-mark" title="置顶"><Icon name="pin" size={12} /></span> : null}
      </Link>
    </li>
  );
}

const STATUS = { starting: '正在打开', offline: '离线，改动先存在本机', sending: '正在保存', synced: '都存好了', 'signed-out': '已退出登录' };

export function Sidebar({ onHide }: { onHide: () => void }) {
  const world = useWorld();
  const { openCommand } = useShell();
  const route = useRoute();
  const posts = usePosts();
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
    <nav aria-label="文章">
      <div className="side-top">
        <Link to="/" className="side-name">{world.library.name}</Link>
        <Button icon="search" label={`搜索 ${keys('⌘K')}`} onClick={openCommand} />
        <Button icon="compose" label="新文章" onClick={() => newPost(world)} />
      </div>
      <div className="side-scroll">
        <ul>
          <li><Link to="/" className="side-row" aria-current={route.page === 'posts' ? 'page' : undefined}><Icon name="posts" /><span className="row-label">全部文章</span></Link></li>
          <li><Link to="/tags" className="side-row" aria-current={route.page === 'tags' ? 'page' : undefined}><Icon name="tag" /><span className="row-label">标签</span></Link></li>
        </ul>
        {section('草稿', drafts)}
        {section('已发布', live)}
      </div>
      <div className="side-foot">
        <span className="side-status" data-status={status} role="status">{STATUS[status]}</span>
        <Link to="/settings" className="button button-quiet button-icon" aria-label="设置" title="设置"><Icon name="gear" /></Link>
        <Button icon="sidebar" label={`收起侧栏 ${keys('⌘\\')}`} onClick={onHide} />
      </div>
    </nav>
  );
}
