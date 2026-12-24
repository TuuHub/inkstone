// Every space at once, laid out beside one another. It is the sidebar unfolded:
// each group of it becomes a sheet, and folds up again when something is opened.
// A space shows itself the way it is kept: posts by how far along they are, a
// manual by its numbers, and each with its day. Only notes and a diary say how they
// begin, as their titles say little. The cover of a post is for the pointer.

import { attachHoverCover } from '@bunizao/blocks/hover-cover';
import * as React from 'react';

import { authorsOf, bodyId, hasSteps, isByHand, isLent, tellsState, type Post, type Space } from '#core/shared/model.ts';
import { locale, t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { openMenu } from '#ui/Over.tsx';
import { newPost, postMenu } from './actions.ts';
import { Portrait } from './face/FacePicker.tsx';
import { Head, useLarge } from './Head.tsx';
import { allows, titleOf, useGlimpses, usePosts, useSettings, useWorld } from './library.tsx';
import { Logo } from './Marks.tsx';
import { byDay, dateOf, Dot, Face, inOrder, useSign } from './parts.tsx';
import { prefer, turn, usePrefs } from './prefs.ts';
import { go, Link, to } from './route.ts';
import { useShell } from './shell.ts';
import { KEYS, rowKeys } from './shortcuts.ts';
import { Naming, NewSpace } from './Sidebar.tsx';
import { newLabel, spaceMenu } from './SpaceMenu.ts';
import { arrange, byHeight, carriedPost, drag, dragSpace, moveTo, nameSpace, notesIn, place, SpaceIcon, spaceName, useDrop, useNamed, useSpaces } from './spaces.tsx';
import { pictureUrl } from './sync/files.ts';
import { inSmall } from './ui/Img.tsx';
import { Button, Keys, Menu, NARROW, Pop, useMedia } from './ui/ui.tsx';

/** What a space is turned by from what is usual for its kind: only notes say how they begin, under their title. */
const turnOf = ({ kind, id }: Space) => `says:${kind}:${id}`;
/** How many a space shows, and the rest a click away. One more is shown rather than said. None goes because more is said of the others. */
const mostOf = ({ space, tells }: Kept) => (tells && space.kind === 'notes' ? 6 : 10);
/** Sheets are never narrower than this, in px, and this far apart. */
const LEAST = 280;
const GAP = 16;

// As short as it can be said: the day of this year, and of another one the month. A diary has its weekdays, as in its list.
const inDay = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
const inDiary = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', weekday: 'short' });
const inYear = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short' });
const dayIn = (at: string, diary: boolean) => { const date = new Date(at); return (date.getFullYear() !== new Date().getFullYear() ? inYear : diary ? inDiary : inDay).format(date).replace('日周', '日 周'); };

interface Kept { space: Space; posts: Post[]; tells: boolean; lent?: boolean }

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
  const [middle, large] = useLarge(t('All spaces'));
  const covers = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => attachHoverCover(covers.current!, { row: '.room-row', beside: (row) => row.closest('.room')!, gap: 8, referrerPolicy: 'no-referrer' }), []);
  const whole: Kept[] = spaces.filter(({ id }) => !isLent(id) && !prefs.hidden.includes(id)).map((space) => ({ space, posts: lying(space, posts), tells: (space.kind === 'notes') !== prefs.folds.includes(turnOf(space)) }));
  const lent = posts.filter((post) => isLent(post.space) && spaces.some(({ id }) => id === post.space)).toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (lent.length) { const space = spaces.find(({ id }) => id === lent[0]!.space)!; whole.unshift({ space, posts: lent, tells: space.kind === 'notes', lent: true }); }
  const runs = allows(world, 'manage', 'all');
  const { person } = world.library;
  const [first] = authorsOf({ authors: [] }, settings);
  const me = person ?? first;
  // One button for all that is not in a space.
  const more = (
    <Pop label={t('More')} placement="bottom-end" button={(props) => (narrow || !me ? <Button icon="more" label={t('More')} {...props} /> : (
      <button type="button" className="rooms-me" aria-label={me.name} data-tip={me.name} {...props}>{person ? <Portrait look={world.library.faces?.[person.id] ?? person.avatar} size={24} /> : <Face of={first!} size={24} />}</button>
    ))}>
      {(close) => <Menu onDone={close} items={[
        { id: 'home', label: t('Use as home'), icon: 'home', many: true, checked: prefs.opens === 'spaces', run: () => prefer({ opens: prefs.opens === 'spaces' ? 'last' : 'spaces' }) },
        { id: 'docs', label: t('Docs'), icon: 'book', apart: true, run: () => go(to.doc()) },
        { id: 'settings', label: t('Settings'), icon: 'gear', keys: KEYS.settings, run: () => go(to.settings()) },
      ]} />}
    </Pop>
  );
  // Drawn, so that its strokes are as long as we want them, and the same in every browser.
  const kept = <NewSpace button={(props) => <button type="button" className="room-new" {...props}><svg aria-hidden="true"><rect width="100%" height="100%" rx="12" /></svg><Icon name="plus" /><span>{t('New space')}</span></button>} />;
  return (
    <>
      {narrow ? <Head sideOpen={false} middle={middle} end={<>{!tabs && <Button icon="search" label={t('Search')} onClick={openCommand} />}{more}</>} /> : (
        <Head sideOpen end={more}>
          <Link to={to.spaces()} className="side-name rooms-name"><Logo of={settings} /><span>{settings.name}</span></Link>
          <Button icon="sidebar" label={t('Open sidebar')} shortcut={KEYS.side} onClick={openSide} />
          <button type="button" className="side-search rooms-search" onClick={openCommand}><Icon name="search" /><span>{t('Search')}</span><Keys of={KEYS.commands} /></button>
        </Head>
      )}
      <div ref={covers} className="scroll rooms">
        {narrow ? <h1 ref={large} className="shelf">{t('All spaces')}</h1> : <h1 className="unseen">{t('All spaces')}</h1>}
        <Sheets rooms={whole} last={runs && kept} />
      </div>
    </>
  );
}

/** About how high one will be, to tell which column is the shortest. Nothing is measured, so nothing moves once it is there. */
const heightOf = (room: Kept) => 52 + Math.min(room.posts.length, mostOf(room) + 1) * (room.tells ? 52 : 32);

/** In as many columns as there is room for, each one under the shortest. The first stand in the first row, from the left. */
function Sheets({ rooms, last }: { rooms: Kept[]; last: React.ReactNode }) {
  const box = React.useRef<HTMLDivElement>(null);
  const [fit, setFit] = React.useState(0);
  React.useLayoutEffect(() => {
    const look = () => setFit(Math.max(1, Math.min(5, Math.floor((box.current!.clientWidth + GAP) / (LEAST + GAP)))));
    look();
    const watch = new ResizeObserver(look);
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  // Each stays in its column while there is work in it, also when what is in it gets more or less: somebody may be writing its name.
  const [highs] = React.useState(() => new Map<string, number>());
  const high = (room: Kept) => {
    if (!rooms.some(({ posts }) => posts.length)) return heightOf(room);
    const key = room.lent ? 'lent' : room.space.id;
    if (!highs.has(key)) highs.set(key, heightOf(room));
    return highs.get(key)!;
  };
  // No more of them than there is something for.
  const columns = Array.from({ length: Math.min(fit, rooms.length + (last ? 1 : 0)) }, () => ({ high: 0, rooms: [] as Kept[] }));
  const shortest = () => columns.reduce((least, column) => (column.high < least.high ? column : least), columns[0]!);
  for (const room of fit ? rooms : []) { const column = shortest(); column.rooms.push(room); column.high += high(room) + GAP; }
  const end = columns.length ? shortest() : null;
  return (
    <div ref={box} className="rooms-row">
      {columns.map((column, at) => <div key={at} className="rooms-column">{column.rooms.map((room) => <Room key={room.space.id} {...room} />)}{column === end && last}</div>)}
    </div>
  );
}

function Room(room: Kept) {
  const { space, posts, tells, lent } = room;
  const world = useWorld();
  const all = usePosts();
  const naming = useNamed() === space.id;
  const items = lent ? [] : spaceMenu(world, space);
  // Only here is it said or not: how much a list says is chosen for all of them in the settings.
  if (!lent) items.splice(items.findIndex(({ id }) => id === 'manner') + 1 || items.length, 0, { id: 'says', label: t('Show excerpts'), icon: 'text', many: true, checked: tells, run: () => turn([turnOf(space)]) });
  const runs = allows(world, 'manage', 'all') && !lent;
  const writes = allows(world, 'write', space.id) && !lent;
  const drop = useDrop((id) => { const post = all.find((other) => other.id === id); if (post) void moveTo(world, post, space); }, (_, id) => (lent || all.find((post) => post.id === id)?.space === space.id ? null : 'in'));
  const sort = useDrop((id, where) => { if (where !== 'in') arrange(world, id, space.id, where); }, ({ currentTarget, clientY }, id) => {
    if (id === space.id || lent) return null;
    const { top, height } = currentTarget.getBoundingClientRect();
    return clientY - top < height / 2 ? 'before' : 'after';
  }, 'space');
  const most = mostOf(room);
  const shown = posts.slice(0, posts.length === most + 1 ? most + 1 : most);
  // Where it will lie is not for whoever drops it to say, except by hand: so it is shown.
  const comes = drop['data-drop'] ? all.find(({ id }) => id === carriedPost()) : undefined;
  const at = comes ? lying(space, [...all.filter((post) => post !== comes), { ...comes, space: space.id, under: '', order: Infinity }]).findIndex(({ id }) => id === comes.id) : -1;
  const name = lent ? t('Shared with you') : spaceName(space);
  return (
    <section className="room" aria-label={name} data-sort={sort['data-drop']} {...drop} style={{ '--room': `room-${lent ? 'lent' : space.id}` } as React.CSSProperties}>
      {/* Over all of it, as with the groups of the sidebar. */}
      <div className="room-sheet" {...sort} data-drop={undefined}>
        <header className="room-head" {...rowKeys(() => items, name)} onContextMenu={(event) => { if (items.length) openMenu(event, items, name); }}>
          {naming ? <Naming space={space} onDone={() => nameSpace(null)} /> : (
            <>
              <h2><Link data-whole to={to.shelf('all', space.id)} draggable={runs} onDragStart={(event) => dragSpace(event, space)}>{lent ? <Icon name="people" /> : <SpaceIcon space={space} />}<span className="row-label">{name}</span></Link></h2>
              <span className="room-does">
                {items.length > 0 && <Pop label={name} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>{(close) => <Menu items={items} onDone={close} />}</Pop>}
                {writes && <Button icon="plus" label={newLabel(space)} onClick={() => newPost(world, { space: space.id })} />}
              </span>
            </>
          )}
        </header>
        <ul className="room-list" data-tells={tells || undefined}>
          {shown.map((post, index) => <Row key={post.id} post={post} space={space} tells={tells} nth={index + 1} lands={at === index ? 'before' : at >= shown.length && index === shown.length - 1 ? 'after' : undefined} />)}
          {posts.length > shown.length && <li className="room-others"><Link to={to.shelf('all', space.id)}>{t('{n} more', { n: posts.length - shown.length })}</Link></li>}
        </ul>
      </div>
    </section>
  );
}

function Row({ post, space, tells, nth, lands }: { post: Post; space: Space; tells: boolean; nth: number; /** What is dragged over the space will lie beside it. */ lands: 'before' | 'after' | undefined }) {
  const world = useWorld();
  const posts = usePosts();
  const sign = useSign(post);
  const glimpse = useGlimpses()[bodyId(post, post.lang)];
  const byHand = isByHand(space) && !isLent(space.id);
  const drop = useDrop((id, where) => void place(world, id, post, where), (event, id) => {
    if (!byHand || id === post.id) return null;
    event.stopPropagation();
    return byHeight(event);
  });
  const diary = space.kind === 'notes' && !isByHand(space) && !isLent(space.id);
  const at = diary ? post.createdAt : dateOf(post);
  const stands = tellsState(space) && !(sign === 'writing' && !hasSteps(space));
  const under = byHand ? notesIn(posts, space.id, post.id) : [];
  const opening = under.length ? under.map((one) => titleOf(one)).join(' · ') : post.excerpt || glimpse?.opening || '';
  // Its text is still on the way here: the line is kept free for how it begins.
  const unread = !opening && !glimpse;
  const cover = pictureUrl(post.shareImage || glimpse?.picture || '');
  // A manual says where it stands, and only then how far along it is.
  const numbered = byHand && tellsState(space);
  const state = stands && !(numbered && sign === 'live') && <Dot state={sign} />;
  return (
    <li className="room-row" data-cover={cover ? inSmall(cover) : undefined} draggable onDragStart={(event) => drag(event, post)} {...rowKeys(() => postMenu(world, post), titleOf(post))} onContextMenu={(event) => openMenu(event, postMenu(world, post), titleOf(post))} {...drop} data-drop={drop['data-drop'] ?? lands}>
      {numbered ? <span className="room-mark">{nth}</span> : space.kind === 'site' ? <span className="room-mark">{state}</span> : null}
      <div className="room-text">
        <div className="room-line">
          <h3><Link data-over data-whole to={to.post(post.id)} lang={post.lang}>{titleOf(post)}</Link></h3>
          {numbered && state}
          <time dateTime={at}>{dayIn(at, diary)}</time>
        </div>
        {tells && (opening || unread) && <p data-unread={unread || undefined} lang={post.lang}>{opening}</p>}
      </div>
    </li>
  );
}
