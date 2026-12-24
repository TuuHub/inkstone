// Every space at once, laid out beside one another. It is the sidebar unfolded:
// each group of it becomes a sheet, and folds up again when something is opened.
// A space shows itself the way it is kept: posts by how far along they are, a
// manual by its numbers, a diary by its days.

import * as React from 'react';

import { authorsOf, bodyId, hasSteps, isByHand, isLent, tellsState, type Post, type Space } from '#core/shared/model.ts';
import type { Prefs } from '#core/shared/prefs.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { openMenu } from '#ui/Over.tsx';
import { newPost, postMenu } from './actions.ts';
import { Portrait } from './face/FacePicker.tsx';
import { Head, useLarge } from './Head.tsx';
import { allows, titleOf, useGlimpses, useKeptPosts, usePosts, useSettings, useWorld } from './library.tsx';
import { Logo } from './Marks.tsx';
import { byDay, Dot, Face, inOrder, useSign } from './parts.tsx';
import { prefer, usePrefs } from './prefs.ts';
import { go, Link, to } from './route.ts';
import { useShell } from './shell.ts';
import { KEYS, rowKeys } from './shortcuts.ts';
import { Naming, NewSpace } from './Sidebar.tsx';
import { newLabel, spaceMenu } from './SpaceMenu.ts';
import { arrange, byHeight, drag, dragSpace, moveTo, nameSpace, notesIn, place, SpaceIcon, spaceName, useDrop, useNamed, useSpaces } from './spaces.tsx';
import { pictureUrl } from './sync/files.ts';
import { useTrash } from './Trash.tsx';
import { Segments } from '#ui/Segments.tsx';
import { Img, inSmall } from './ui/Img.tsx';
import { Button, Keys, Menu, moment, NARROW, Pop, useMedia } from './ui/ui.tsx';
import { Faces, inShort, useNeeds } from './Waiting.tsx';

/** PREVIEW ONLY: three ways to lay them out, until one is chosen. */
type Lay = 'sheets' | 'lanes' | 'index';
const LAYS: [Lay, string][] = [['sheets', '错落'], ['lanes', '并排'], ['index', '目录']];

/** How many a space shows, and the rest a click away. One more is shown rather than said. */
const MOST: Record<Lay, number> = { sheets: 8, lanes: 24, index: 9 };
/** Sheets are never narrower than this, in px, and this far apart. */
const LEAST = 280;
const GAP = 16;

interface Kept { space: Space; posts: Post[]; lent?: boolean }

/** What lies in a space, in the order it is kept in. */
const lying = (space: Space, posts: Post[]): Post[] => {
  if (isByHand(space)) return notesIn(posts, space.id);
  const mine = posts.filter((post) => post.space === space.id && !post.archivedAt);
  return space.kind === 'notes' ? byDay(mine) : inOrder(mine, hasSteps(space));
};

export function Rooms() {
  const world = useWorld();
  const posts = usePosts();
  const spaces = useSpaces();
  const prefs = usePrefs();
  const narrow = useMedia(NARROW);
  const { tabs, openCommand, openSide } = useShell();
  const settings = useSettings();
  const [lay, setLay] = React.useState<Lay>(() => (localStorage.getItem('lay') as Lay | null) ?? 'sheets');
  const [middle, large] = useLarge(t('All spaces'));
  const whole: Kept[] = spaces.filter(({ id }) => !isLent(id) && !prefs.hidden.includes(id)).map((space) => ({ space, posts: lying(space, posts) }));
  const lent = posts.filter((post) => isLent(post.space) && spaces.some(({ id }) => id === post.space)).toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (lent.length) whole.unshift({ space: spaces.find(({ id }) => id === lent[0]!.space)!, posts: lent, lent: true });
  const runs = allows(world, 'manage', 'all');
  const { person } = world.library;
  const [first] = authorsOf({ authors: [] }, settings);
  const me = person ?? first;
  const more = (
    <Pop label={t('All spaces')} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
      {(close) => <Menu onDone={close} items={[
        { id: 'home', label: t('Open at start'), icon: 'home', checked: prefs.opens === 'spaces', run: () => prefer({ opens: prefs.opens === 'spaces' ? 'last' : 'spaces' }) },
        { id: 'settings', label: t('Settings'), icon: 'gear', keys: KEYS.settings, run: () => go(to.settings()) },
      ]} />}
    </Pop>
  );
  const kept = <NewSpace button={(props) => <button type="button" className="room-new" {...props}><Icon name="plus" /><span>{t('New space')}</span></button>} />;
  return (
    <>
      {narrow ? <Head sideOpen={false} middle={middle} end={<>{!tabs && <Button icon="search" label={t('Search')} onClick={openCommand} />}{more}</>} /> : (
        <Head sideOpen end={<>
          {more}
          {me && <Link to={to.settings('account')} className="rooms-me" aria-label={me.name} data-tip={me.name}>{person ? <Portrait look={world.library.faces?.[person.id] ?? person.avatar} size={24} /> : <Face of={first!} size={24} />}</Link>}
        </>}>
          <Link to={to.spaces()} className="side-name rooms-name"><Logo of={settings} /><span>{settings.name}</span></Link>
          <Button icon="sidebar" label={t('Open sidebar')} shortcut={KEYS.side} onClick={openSide} />
          <button type="button" className="side-search rooms-search" onClick={openCommand}><Icon name="search" /><span>{t('Search')}</span><Keys of={KEYS.commands} /></button>
        </Head>
      )}
      <div className="scroll rooms" data-lay={lay} data-list={prefs.list}>
        {narrow ? <h1 ref={large} className="shelf">{t('All spaces')}</h1> : <h1 className="unseen">{t('All spaces')}</h1>}
        {lay === 'sheets' ? <Sheets rooms={whole} list={prefs.list} last={runs && kept} /> : (
          <div className="rooms-row">{whole.map((room) => <Room key={room.space.id} {...room} lay={lay} />)}{runs && kept}</div>
        )}
        <Rest />
      </div>
      <div className="lay-pick"><Segments label="摊法" value={lay} options={LAYS} onChange={(next) => { localStorage.setItem('lay', next); setLay(next); }} /></div>
    </>
  );
}

/** What is in no space. */
function Rest() {
  const { hidden } = usePrefs();
  const trash = useTrash();
  const kept = [useKeptPosts('template'), useKeptPosts('snippet')].flat();
  const shows = (id: string) => !hidden.includes(id);
  return (
    <nav className="rooms-rest" aria-label={t('More')}>
      {shows('tags') && <Link to={to.tags()}>{t('Tags')}</Link>}
      {shows('templates') && kept.length > 0 && <Link to={to.templates()}>{t('Templates')}</Link>}
      {shows('trash') && trash.length > 0 && <Link to={to.trash()}>{t('Trash')}</Link>}
    </nav>
  );
}

/** About how high one will be, to tell which column is the shortest. Nothing is measured, so nothing moves once it is there. */
const heightOf = ({ posts, space }: Kept, list: Prefs['list']) => 60 + Math.min(posts.length, MOST.sheets + 1) * (list === 'full' && !(isByHand(space) && space.kind === 'site') ? 54 : 32);

/** In as many columns as there is room for, each one under the shortest. The first stand in the first row, from the left. */
function Sheets({ rooms, list, last }: { rooms: Kept[]; list: Prefs['list']; last: React.ReactNode }) {
  const box = React.useRef<HTMLDivElement>(null);
  const [fit, setFit] = React.useState(0);
  React.useLayoutEffect(() => {
    const look = () => setFit(Math.max(1, Math.min(5, Math.floor((box.current!.clientWidth + GAP) / (LEAST + GAP)))));
    look();
    const watch = new ResizeObserver(look);
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const columns = Array.from({ length: fit }, () => ({ high: 0, rooms: [] as Kept[] }));
  const shortest = () => columns.reduce((least, column) => (column.high < least.high ? column : least), columns[0]!);
  for (const room of fit ? rooms : []) { const column = shortest(); column.rooms.push(room); column.high += heightOf(room, list) + GAP; }
  const end = fit ? shortest() : null;
  return (
    <div ref={box} className="rooms-row">
      {columns.map((column, at) => <div key={at} className="rooms-column">{column.rooms.map((room) => <Room key={room.space.id} {...room} lay="sheets" />)}{column === end && last}</div>)}
    </div>
  );
}

function Room({ space, posts, lent, lay }: Kept & { lay: Lay }) {
  const world = useWorld();
  const all = usePosts();
  const naming = useNamed() === space.id;
  const items = lent ? [] : spaceMenu(world, space);
  const runs = allows(world, 'manage', 'all') && !lent;
  const writes = allows(world, 'write', space.id) && !lent;
  const drop = useDrop((id) => { const post = all.find((other) => other.id === id); if (post) void moveTo(world, post, space); }, (_, id) => (lent || all.find((post) => post.id === id)?.space === space.id ? null : 'in'));
  const sort = useDrop((id, where) => { if (where !== 'in') arrange(world, id, space.id, where); }, ({ currentTarget, clientX, clientY }, id) => {
    if (id === space.id || lent) return null;
    const { left, top, width, height } = currentTarget.getBoundingClientRect();
    return (lay === 'lanes' ? clientX - left < width / 2 : clientY - top < height / 2) ? 'before' : 'after';
  }, 'space');
  const most = MOST[lay];
  const shown = posts.slice(0, posts.length === most + 1 ? most + 1 : most);
  const name = lent ? t('Shared with you') : spaceName(space);
  return (
    <section className="room" aria-label={name} data-sort={sort['data-drop']} {...drop} style={{ '--room': `room-${lent ? 'lent' : space.id}` } as React.CSSProperties}>
      {/* Over all of it, as with the groups of the sidebar. */}
      <div className="room-sheet" {...sort} data-drop={undefined}>
        <header className="room-head" {...rowKeys(() => items, name)} onContextMenu={(event) => { if (items.length) openMenu(event, items, name); }}>
          {naming ? <Naming space={space} onDone={() => nameSpace(null)} /> : (
            <>
              <h2><Link data-whole to={to.shelf('all', space.id)} draggable={runs} onDragStart={(event) => dragSpace(event, space)}>{lent ? <Icon name="people" /> : <SpaceIcon space={space} />}<span className="row-label">{name}</span></Link></h2>
              {posts.length > 0 && <span className="room-count">{posts.length}</span>}
              <span className="room-does">
                {items.length > 0 && <Pop label={name} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>{(close) => <Menu items={items} onDone={close} />}</Pop>}
                {writes && <Button icon="plus" label={newLabel(space)} onClick={() => newPost(world, { space: space.id })} />}
              </span>
            </>
          )}
        </header>
        <ul className="room-list">
          {shown.map((post, index) => <Row key={post.id} post={post} space={space} nth={index + 1} />)}
          {posts.length > shown.length && <li className="room-others"><Link to={to.shelf('all', space.id)}>{t('{n} more', { n: posts.length - shown.length })}</Link></li>}
        </ul>
      </div>
    </section>
  );
}

function Row({ post, space, nth }: { post: Post; space: Space; nth: number }) {
  const world = useWorld();
  const posts = usePosts();
  const sign = useSign(post);
  const glimpse = useGlimpses()[bodyId(post, post.lang)];
  const needs = (useNeeds().get(post.id) ?? []).filter(({ kind }) => kind !== 'back' && kind !== 'late');
  const byHand = isByHand(space) && !isLent(space.id);
  const drop = useDrop((id, where) => void place(world, id, post, where), (event, id) => {
    if (!byHand || id === post.id) return null;
    event.stopPropagation();
    return byHeight(event);
  });
  const diary = space.kind === 'notes' && !isByHand(space) && !isLent(space.id);
  const tells = tellsState(space) && !(sign === 'writing' && !hasSteps(space)) && sign !== 'live';
  const under = byHand ? notesIn(posts, space.id, post.id) : [];
  const opening = under.length ? under.map((one) => titleOf(one)).join(' · ') : post.excerpt || glimpse?.opening || '';
  // Its text is still on the way here: the line is kept free for how it begins.
  const unread = !opening && !glimpse;
  const cover = byHand ? '' : pictureUrl(post.shareImage || glimpse?.picture || '');
  // A manual says where it stands, and only then how far along it is.
  const numbered = byHand && tellsState(space);
  const state = tells && <Dot state={sign} />;
  return (
    <li className="room-row" draggable onDragStart={(event) => drag(event, post)} {...rowKeys(() => postMenu(world, post), titleOf(post))} onContextMenu={(event) => openMenu(event, postMenu(world, post), titleOf(post))} {...drop}>
      {numbered ? <span className="room-mark room-number">{nth}</span> : diary ? <time className="room-mark room-day" dateTime={post.createdAt} data-tip={moment(post.createdAt)}>{new Date(post.createdAt).getDate()}</time> : space.kind === 'site' ? <span className="room-mark">{state}</span> : null}
      <div className="room-text">
        <div className="room-line">
          <h3><Link data-over data-whole to={to.post(post.id)} lang={post.lang}>{titleOf(post)}</Link></h3>
          {numbered && state}
          {needs[0] && <span className="room-needs" data-tip={needs.map(inShort).join('\n')}><Faces of={needs[0].by} /><span className="unseen">{needs.map(inShort).join(', ')}</span></span>}
        </div>
        {(opening || unread) && !numbered && <p data-unread={unread || undefined} lang={post.lang}>{opening}</p>}
      </div>
      {cover && <Img className="room-cover" src={inSmall(cover)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} />}
    </li>
  );
}
