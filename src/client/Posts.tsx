import * as React from 'react';

import { bodyId, hasSteps, isBack, isByHand, isDeferred, isLent, tellsState, type Post, type Space } from '#core/shared/model.ts';
import type { Prefs } from '#core/shared/prefs.ts';
import { atWidth } from '#core/shared/pictures.ts';
import { locale, t } from '#core/shared/words.ts';
import { newPost, postMenu } from './actions.ts';
import { Contents } from './Contents.tsx';
import type { Glimpse } from './glimpses.ts';
import { Icon } from './icons.tsx';
import { Jobs } from './Jobs.tsx';
import { allows, titleOf, useGlimpses, usePosts, useRoom, useTags, useToday, useWorld } from './library.tsx';
import { byNeed, wholes, type Need } from './needs.ts';
import { Head } from './Head.tsx';
import { byDay, dateOf, Dot, inOrder, inShelf, SHELF_NAMES, STATE_NAMES, useStanding, useStandingWords, type Standing } from './parts.tsx';
import { usePrefs } from './prefs.ts';
import { go, Link, to, type Shelf } from './route.ts';
import { onScroll, scrollerOf } from './scroll.ts';
import { useShell } from './shell.ts';
import { KEYS, rowKeys } from './shortcuts.ts';
import { newLabel, spaceMenu } from './SpaceMenu.ts';
import { drag, shelvesOf, spaceName, useSpaces } from './spaces.tsx';
import { pictureUrl } from './sync/files.ts';
import { openMenu } from './ui/Over.tsx';
import { Ink } from './ui/Ink.tsx';
import { Button, Menu, moment, NARROW, Pop, useMedia, type MenuItem } from './ui/ui.tsx';
import { Img } from './ui/Img.tsx';
import { useNeeds, Waiting } from './Waiting.tsx';
import { useWants, Wants } from './Wants.tsx';

const inMonth = new Intl.DateTimeFormat(locale, { month: 'short' });
const inDay = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
const inWeek = new Intl.DateTimeFormat(locale, { weekday: 'short' });
const EMPTY: Partial<Record<Shelf, string>> = { all: t('Blank paper'), drafts: t('No drafts'), published: t('Nothing published yet') };
const year = new Intl.DateTimeFormat(locale, { year: 'numeric' });
const longMonth = new Intl.DateTimeFormat(locale, { month: 'long' });
const longerMonth = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' });
/** The month something was begun in, and its year once that is over. */
const monthOf = ({ createdAt }: Post) => { const date = new Date(createdAt); return (date.getFullYear() === new Date().getFullYear() ? longMonth : longerMonth).format(date); };
/** `steps`: drafts by how far along they are, where there is nothing but them. */
const groupOf = (post: Post, steps: boolean) => (post.live ? year.format(new Date(post.publishedAt!)) : post.archivedAt ? SHELF_NAMES.archived : isDeferred(post) ? SHELF_NAMES.deferred : steps ? STATE_NAMES[post.due ? 'due' : post.stage] : SHELF_NAMES.drafts);

/** Its picture, or nothing at all when it will not open. */
function Cover({ src }: { src: string }) {
  const [bad, setBad] = React.useState<string | null>(null);
  if (bad === src) return null;
  return <Img className="entry-cover" src={atWidth(src, 480)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => setBad(src)} />;
}

const STILL: ReadonlySet<Standing> = new Set(['writing', 'live', 'archived']);
interface Told { post: Post; diary?: boolean; tags: Map<string, string>; glimpse: Glimpse | undefined; needs: Need[]; steps: boolean; /** On a phone the day is said in the row, and not beside it. */ narrow: boolean }

// A library can hold thousands. Each is there with its title and its opening,
// so that the browser finds it, and gets the rest once it is about to be seen.
const AT_ONCE = 24;
const NONE: Need[] = [];
const waiting = new WeakMap<Element, () => void>();
const watches = new WeakMap<Element, IntersectionObserver>();
/** Once this is near what is seen of the list. */
function nearing(element: Element, then: () => void): () => void {
  const root = scrollerOf(element);
  const watch = watches.get(root) ?? new IntersectionObserver((seen, self) => {
    for (const { isIntersecting, target } of seen) if (isIntersecting) { self.unobserve(target); waiting.get(target)?.(); }
  }, { root: root === document.documentElement ? null : root, rootMargin: '1200px 0px' });
  watches.set(root, watch);
  waiting.set(element, then);
  watch.observe(element);
  return () => watch.unobserve(element);
}

export function Entry({ far = false, ...told }: Told & { /** Too far down to be seen at first. */ far?: boolean }) {
  const world = useWorld();
  const row = React.useRef<HTMLLIElement>(null);
  const [near, setNear] = React.useState(!far);
  React.useEffect(() => (near ? undefined : nearing(row.current!, () => setNear(true))), [near]);
  const { post, glimpse, diary, narrow } = told;
  const opening = post.excerpt || glimpse?.opening || '';
  // Its text is still on the way here: the line is kept free for how it begins.
  const unread = !opening && !glimpse;
  // What will be there makes its height.
  const like = near ? undefined : [(opening || unread) && 'opening', post.tags.length > 0 && 'tags', (post.shareImage || glimpse?.picture) && 'cover'].filter(Boolean).join(' ');
  return (
    <li ref={row} className="entry" data-far={like} draggable onDragStart={(event) => drag(event, post)} {...rowKeys(() => postMenu(world, post), titleOf(post))} onContextMenu={(event) => openMenu(event, postMenu(world, post), titleOf(post))}>
      {near && !narrow && <Day date={diary ? post.createdAt : dateOf(post)} diary={diary} />}
      <div className="entry-text">
        <h3 className="entry-title">
          <Link to={to.post(post.id)} lang={post.lang}>{titleOf(post)}</Link>
          {post.featured && <span className="entry-mark" title={t('Pinned')}><Icon name="pin" size={14} /></span>}
          {post.visibility === 'page' && <span className="entry-mark" title={t('Page')}><Icon name="file" size={14} /></span>}
          {post.visibility === 'unlisted' && <span className="entry-mark" title={t('Unlisted')}><Icon name="hidden" size={14} /></span>}
        </h3>
        <p className="entry-opening" data-unread={unread || undefined} lang={post.lang}>{opening}</p>
      </div>
      {near && <Rest {...told} />}
    </li>
  );
}

const Day = ({ date, diary }: { date: string; diary?: boolean }) => <time className="entry-date" dateTime={date} title={moment(date)}><b>{new Date(date).getDate()}</b><span>{(diary ? inWeek : inMonth).format(new Date(date))}</span></time>;

const When = ({ date, diary }: { date: string; diary?: boolean }) => <time className="entry-when" dateTime={date} title={moment(date)}>{inDay.format(new Date(date))}{diary && ` ${inWeek.format(new Date(date))}`}</time>;

/** How it stands, its picture, and what can be done with it. */
function Rest({ post, tags, glimpse, steps, needs, narrow, diary }: Told) {
  const world = useWorld();
  const standing = useStanding(post);
  const words = useStandingWords(post);
  const today = useToday();
  const back = useRoom(post).kind === 'site' && isBack(post, today);
  const cover = pictureUrl(post.shareImage || glimpse?.picture || '');
  // On a phone there is one line, and what waits is more than what it is about.
  const mine = narrow && needs.length ? [] : post.tags.filter((id) => tags.has(id));
  return (
    <>
      <div className="entry-foot">
        {/* Most are being written, or out and settled, and those say nothing. */}
        {(back || standing === 'deferred' || post.due || !(steps || STILL.has(standing))) && <span className="entry-state" data-state={standing}><Dot state={back ? 'deferred' : standing} /><span>{words}</span></span>}
        <Waiting post={post} needs={needs} known={standing === 'news'} />
        {narrow && <When date={diary ? post.createdAt : dateOf(post)} diary={diary} />}
        {mine.length > 0 && <span className="entry-tags">{narrow ? mine.map((id) => <span key={id}>{tags.get(id)}</span>) : mine.map((id) => <Link key={id} to={to.tag(id)}>{tags.get(id)}</Link>)}</span>}
      </div>
      {cover && <Cover src={cover} />}
      <span className="entry-more">
        <Pop label={titleOf(post)} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
          {(close) => <Menu items={postMenu(world, post)} onDone={close} />}
        </Pop>
      </span>
    </>
  );
}

/** What of each post is in the list, as whoever is here likes it: styles.css leaves the rest out. */
export const howListed = ({ dense, covers, openings, tags }: Prefs) => ({ 'data-dense': dense || undefined, 'data-no-covers': !covers || undefined, 'data-no-openings': !openings || undefined, 'data-no-tags': !tags || undefined });

/** Posts one under the other, by year once they are out. `space` and `shelf`: which part of it this is, when it is one. */
export function Entries({ posts, space, shelf, named = false }: { posts: Post[]; space?: Space; shelf?: Shelf; /** There is more than posts in it. */ named?: boolean }) {
  const tags = useTags();
  const glimpses = useGlimpses();
  const names = React.useMemo(() => new Map(tags.map((tag) => [tag.id, tag.name])), [tags]);
  const needs = useNeeds();
  const narrow = useMedia(NARROW);
  const staged = !space || hasSteps(space);
  const urgent = shelf === 'waiting';
  // Drafts by how far along they are, where there is nothing but them.
  const steps = shelf === 'drafts' && staged;
  // A diary goes by the day something was begun, whatever was done to it since.
  const diary = space?.kind === 'notes' && !isByHand(space);
  // What waits for somebody comes with the most pressing first.
  const groups = urgent ? new Map(posts.length ? [[named ? t('Posts@site') : '', posts.toSorted(byNeed(needs))]] : []) : diary ? Map.groupBy(byDay(posts), monthOf) : Map.groupBy(inOrder(posts, staged), (post) => groupOf(post, steps));
  let nth = 0;
  return (
    <>
      {[...groups].map(([name, list]) => (
        <section key={name}>
          {name && (urgent || groups.size > 1 || diary || list[0]!.live) && <h2>{name}</h2>}
          <ul>{list.map((post) => <Entry key={post.id} post={post} diary={diary} tags={names} glimpse={glimpses[bodyId(post, post.lang)]} steps={steps} needs={needs.get(post.id) ?? NONE} narrow={narrow} far={(nth += 1) > AT_ONCE} />)}</ul>
        </section>
      ))}
    </>
  );
}

export function Posts({ space: at, shelf, sideOpen }: { space: string; shelf: Shelf; sideOpen: boolean }) {
  const world = useWorld();
  const prefs = usePrefs();
  const space = useSpaces().find(({ id }) => id === at);
  const all = usePosts();
  // What was shared one by one is one list, whatever each is for.
  const posts = all.filter((post) => post.space === at || (isLent(at) && isLent(post.space)));
  const needs = useNeeds();
  const wants = useWants(at);
  const today = useToday();
  const within = (id: Shelf) => (id === 'waiting' ? posts.filter((post) => needs.has(post.id)) : posts.filter((post) => inShelf(id, post, today)));
  const shown = within(shelf);
  const asked = shelf === 'waiting' ? wants : [];
  const jobs = shelf === 'waiting' ? wholes(shown.filter((post) => allows(world, 'write', post))) : [];
  const writes = allows(world, 'write', at);
  const begin = () => newPost(world, { space: at });
  const narrow = useMedia(NARROW);
  const { openCommand } = useShell();
  // On a phone the name of the list stands large over it, and goes up into the line at the top.
  const [title, setTitle] = React.useState<HTMLElement | null>(null);
  const [past, setPast] = React.useState(false);
  React.useEffect(() => {
    if (!title) { setPast(false); return undefined; }
    const look = () => setPast(title.getBoundingClientRect().bottom < 52);
    look();
    return onScroll(title, look);
  }, [title]);
  if (!space) return <><Head sideOpen={sideOpen}>{null}</Head>{world.sync.status !== 'starting' && <div className="blank"><p>{t('Nothing here yet')}</p></div>}</>;
  const name = spaceName(space);
  const items = spaceMenu(world, space, { named: sideOpen, left: true });
  const rows = (over: React.ReactNode) => (
    <div className="scroll">
      {over}
      {shown.length || asked.length ? (
        <div className="entries" {...howListed(prefs)}>
          <Wants wants={asked} />
          <Jobs jobs={jobs} />
          {shelf === 'all' && isByHand(space) && tellsState(space) && !isLent(at) ? <Contents space={space} /> : <Entries posts={shown} space={space} shelf={shelf} named={asked.length + jobs.length > 0} />}
        </div>
      ) : (
        <div className="blank blank-ink">
          <Ink />
          <h2>{EMPTY[shelf] ?? t('Nothing here yet')}</h2>
          {writes && (shelf === 'all' || shelf === 'drafts') && <Button kind="main" onClick={begin}>{newLabel(space)}</Button>}
          {space.kind === 'site' && writes && !posts.length && <Link to={to.settings('data')}>{t('Import')}</Link>}
        </div>
      )}
    </div>
  );
  const shelves = (['all', ...shelvesOf(space)] as Shelf[]).map((id) => ({ id, name: id === 'all' ? name : SHELF_NAMES[id], count: within(id).length + (id === 'waiting' ? wants.length : 0) })).filter(({ id, count }) => count || id === 'all' || id === shelf);
  const called = shelf === 'all' ? name : SHELF_NAMES[shelf];
  if (narrow) {
    return (
      <>
        <Head sideOpen={false}>
          <span className="head-now" data-shown={past || undefined} aria-hidden="true"><span>{called}</span></span>
          <Button icon="search" label={t('Search')} onClick={openCommand} />
          {items.length > 0 && <Pop label={name} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
            {(close) => <Menu items={items} onDone={close} />}
          </Pop>}
        </Head>
        {rows(
          <h1 ref={setTitle} className="shelf">
            {shelves.length < 2 ? called : (
              <Pop label={called} button={(props) => <button type="button" {...props}><span>{called}</span><Icon name="down" size={18} /></button>}>
                {(close) => <Menu onDone={close} items={shelves.map(({ id, name, count }, index): MenuItem => ({ id, label: name, hint: String(count), checked: shelf === id, apart: index === 1, run: () => go(to.shelf(id, at)) }))} />}
              </Pop>
            )}
          </h1>,
        )}
        {writes && shown.length + asked.length > 0 && <button type="button" className="write-new" aria-label={newLabel(space)} onClick={begin}><Icon name="compose" size={22} /></button>}
      </>
    );
  }
  return (
    <>
      <Head sideOpen={sideOpen}>
        {/* The sidebar has these, as long as it is there. */}
        {sideOpen ? <h1 className="head-title">{called}</h1> : (
          <div className="tabs" role="group" aria-label={spaceName(space)}>
            {shelves.map(({ id, name, count }) => <button key={id} type="button" aria-pressed={shelf === id} onClick={() => go(to.shelf(id, at))}>{name}<span className="tab-count">{count}</span></button>)}
          </div>
        )}
        <span className="head-space" />
        {items.length > 0 && <Pop label={name} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
          {(close) => <Menu items={items} onDone={close} />}
        </Pop>}
        {!sideOpen && writes && <Button icon="compose" kind="plain" shortcut={KEYS.create} className="head-new" onClick={begin}>{newLabel(space)}</Button>}
      </Head>
      {rows(null)}
    </>
  );
}
