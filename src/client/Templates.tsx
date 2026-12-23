// What is kept to be used again: templates that posts begin as, and snippets
// that are put into them. Each is written like any post, on a page of its own.

import { bodyId, MAIN, type Post } from '#core/shared/model.ts';
import { builtIns, calledIn } from '#core/shared/templates.ts';
import { t } from '#core/shared/words.ts';
import { postMenu } from './actions.ts';
import { Icon } from '#ui/icons.tsx';
import { Head, useLarge } from './Head.tsx';
import { titleOf, useGlimpses, useKeptPosts, useSettings, useStatus, useWorld } from './library.tsx';
import { Link, to } from './route.ts';
import { rowKeys } from './shortcuts.ts';
import { keepsIn, newKept } from './templates.ts';
import { openMenu } from '#ui/Over.tsx';
import { Button, Menu, NARROW, Pop, useMedia, type MenuItem } from './ui/ui.tsx';

export function Templates({ sideOpen }: { sideOpen: boolean }) {
  const world = useWorld();
  const narrow = useMedia(NARROW);
  const status = useStatus();
  const { languages } = useSettings();
  const [templates, snippets] = [useKeptPosts('template'), useKeptPosts('snippet')];
  const items = (): MenuItem[] => [
    { id: 'template', label: t('Blank template'), icon: 'template', run: () => void newKept(world, 'template') },
    ...builtIns(languages[0]!).map((like): MenuItem => ({ id: like.id, label: calledIn(like.title), icon: like.icon as 'book', run: () => void newKept(world, 'template', like) })),
    { id: 'snippet', label: t('Snippet'), icon: 'snippet', apart: true, run: () => void newKept(world, 'snippet') },
  ];
  const [middle, large] = useLarge(t('Templates'));
  const none = templates.length + snippets.length === 0;
  return (
    <>
      <Head
        sideOpen={sideOpen}
        middle={middle}
        end={keepsIn(world, MAIN) && (
          <Pop label={t('New')} placement="bottom-end" button={(props) => <Button icon="plus" kind="plain" label={t('New')} {...props}>{!narrow && t('New')}</Button>}>
            {(close) => <Menu items={items()} onDone={close} />}
          </Pop>
        )}
      >
        {!narrow && <h1 className="head-title">{t('Templates')}</h1>}
      </Head>
      <div className="scroll">
        {narrow && <h1 ref={large} className="shelf">{t('Templates')}</h1>}
        {none ? <div className="blank"><p>{status !== 'starting' && t('No templates yet')}</p></div> : (
          <div className="kept-list">
            <Part posts={templates} />
            <Part name={t('Snippets')} posts={snippets} />
          </div>
        )}
      </div>
    </>
  );
}

function Part({ name, posts }: { name?: string; posts: Post[] }) {
  const world = useWorld();
  const glimpses = useGlimpses();
  if (!posts.length) return null;
  return (
    <section>
      {name && <h2>{name}</h2>}
      <ul className="tag-list">
        {posts.map((post) => (
          <li key={post.id} {...rowKeys(() => postMenu(world, post), titleOf(post))} onContextMenu={(event) => openMenu(event, postMenu(world, post), titleOf(post))}>
            <Icon name={post.keptAs!} />
            <Link to={to.post(post.id)} lang={post.lang}>{titleOf(post)}</Link>
            <span className="tag-slug" lang={post.lang}>{glimpses[bodyId(post, post.lang)]?.opening}</span>
            <Pop label={titleOf(post)} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
              {(close) => <Menu items={postMenu(world, post)} onDone={close} />}
            </Pop>
          </li>
        ))}
      </ul>
    </section>
  );
}
