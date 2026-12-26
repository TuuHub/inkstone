import * as React from 'react';

import { bodyId, hasSteps, isByHand, isDeferred, isLent, tellsState, type Post, type Space } from '#core/shared/model.ts';
import type { Prefs } from '#core/shared/prefs.ts';
import { locale, t } from '#core/shared/words.ts';
import { newPost, postMenu } from './actions.ts';
import { Contents } from './Contents.tsx';
import type { Glimpse } from './glimpses.ts';
import { Icon } from '#ui/icons.tsx';
import { Jobs } from './Jobs.tsx';
import { allows, titleOf, useGlimpses, usePosts, useTags, useToday, useWorld } from './library.tsx';
import { byNeed, wholes, type Need } from '#core/shared/needs.ts';
import { Head, useLarge } from './Head.tsx';
import { byDay, dateOf, Dot, inOrder, inShelf, SHELF_NAMES, STATE_NAMES, StandingMark, useStanding } from './parts.tsx';
import { prefs, usePrefs } from './prefs.ts';
import { go, Link, to, type Shelf } from './route.ts';
import { scrollerOf } from './scroll.ts';
import { useShell } from './shell.ts';
import { KEYS, rowKeys } from './shortcuts.ts';
import { newLabel, spaceMenu } from './SpaceMenu.ts';
import { drag, shelvesOf, spaceName, useSpaces } from './spaces.tsx';
import { pictureUrl } from './sync/files.ts';
import { openMenu } from '#ui/Over.tsx';
import { Ink } from './ui/Ink.tsx';
import { Button, dayLines, Menu, moment, NARROW, Pop, shortDay, signOf, useMedia, type MenuItem } from './ui/ui.tsx';
import { Img, inSmall } from './ui/Img.tsx';
import { Knocks, useKnocks } from './Knocks.tsx';
import { useNeeds, Waiting } from './Waiting.tsx';
import { useAsksCome, useWants, Wants } from './Wants.tsx';

const EMPTY: Partial<Record<Shelf, string>> = { all: t('No posts'), drafts: t('No drafts'), published: t('Nothing published yet'), waiting: t('All caught up'), archived: t('Nothing archived') };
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
  return <Img className="entry-cover" src={inSmall(src)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => setBad(src)} />;
}

interface Told { post: Post; diary?: boolean; tags: Map<string, string>; glimpse: Glimpse | undefined; needs: Need[]; /** The heading says how far along it is. */ steps: boolean; /** On a phone the day is said in the row, and not beside it. */ narrow: boolean }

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
  const { post, glimpse, diary, narrow, steps } = told;
  const standing = useStanding(post);
  const opening = post.excerpt || glimpse?.opening || '';
  // Its text is still on the way here: the line is kept free for how it begins.
  const unread = !opening && !glimpse;
  // What will be there makes its height.
  const like = near ? undefined : [(opening || unread) && 'opening', post.tags.some((id) => told.tags.has(id)) && 'tags', (post.shareImage || glimpse?.picture) && 'cover'].filter(Boolean).join(' ');
  return (
    <li ref={row} className="entry" data-far={like} draggable onDragStart={(event) => drag(event, post)} {...rowKeys(() => postMenu(world, post), titleOf(post))} onContextMenu={(event) => openMenu(event, postMenu(world, post), titleOf(post))}>
      {near && !narrow && <Day date={diary ? post.createdAt : dateOf(post)} diary={diary} />}
      <div className="entry-text">
        <h3 className="entry-title">
          <Link data-over data-whole to={to.post(post.id)} lang={post.lang}>{titleOf(post)}</Link>
          {post.featured && <span className="entry-mark" {...signOf(t('Pinned'))}><Icon name="pin" /></span>}
          {post.visibility === 'page' && <span className="entry-mark" {...signOf(t('Page'))}><Icon name="file" /></span>}
          {post.visibility === 'unlisted' && <span className="entry-mark" {...signOf(t('Unlisted'))}><Icon name="hidden" /></span>}
          {/* Out and settled says nothing, and what is put off stands under a heading of its own. */}
          <StandingMark post={post} known={steps || standing === 'live' || standing === 'deferred'} />
        </h3>
        <p className="entry-opening" data-unread={unread || undefined} lang={post.lang}>{opening}</p>
      </div>
      {near && <Rest {...told} />}
    </li>
  );
}

const Day = ({ date, diary }: { date: string; diary?: boolean }) => {
  const [first, second] = dayLines(date, diary);
  return <time className="entry-date" dateTime={date} data-tip={moment(date)} data-dates={diary ? undefined : prefs().dates}><b>{first}</b><span>{second}</span></time>;
};

const When = ({ date, diary }: { date: string; diary?: boolean }) => <time className="entry-when" dateTime={date} data-tip={moment(date)}>{shortDay(date, { week: diary })}</time>;

/** Who waits, its tags, its picture, and what can be done with it. */
function Rest({ post, tags, glimpse, needs, narrow, diary }: Told) {
  const world = useWorld();
  const standing = useStanding(post);
  const cover = pictureUrl(post.shareImage || glimpse?.picture || '');
  // On a phone there is one line, and what waits is more than what it is about.
  const mine = narrow && needs.length ? [] : post.tags.filter((id) => tags.has(id));
  return (
    <>
      <div className="entry-foot">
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
export const howListed = ({ list }: Prefs) => ({ 'data-list': list });

/** Posts one under the other, by year once they are out. `space` and `shelf`: which part of it this is, when it is one. */
export function Entries({ posts, space, shelf, tag, named = false }: { posts: Post[]; space?: Space; shelf?: Shelf; /** They are here for this tag, so that no row has to say it. */ tag?: string; /** There is more than posts in it. */ named?: boolean }) {
  const tags = useTags();
  const glimpses = useGlimpses();
  const names = React.useMemo(() => new Map(tags.filter(({ id }) => id !== tag).map(({ id, name }) => [id, name])), [tags, tag]);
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
          {name && (urgent || groups.size > 1 || diary || list[0]!.live) && <h2>{steps && <Dot state={list[0]!.due ? 'due' : list[0]!.stage} />}{name}</h2>}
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
  const knocks = useKnocks(at);
  const comes = useAsksCome(at) && shelf === 'waiting';
  const today = useToday();
  const within = (id: Shelf) => (id === 'waiting' ? posts.filter((post) => needs.has(post.id)) : posts.filter((post) => inShelf(id, post, today)));
  const shown = within(shelf);
  const asked = shelf === 'waiting' ? wants : [];
  const come = shelf === 'waiting' ? knocks : [];
  const jobs = shelf === 'waiting' ? wholes(shown.filter((post) => allows(world, 'write', post))) : [];
  const writes = allows(world, 'write', at);
  /** Where a new one would show. */
  const begins = writes && (shelf === 'all' || shelf === 'drafts');
  const begin = () => newPost(world, { space: at });
  const narrow = useMedia(NARROW);
  const { openCommand, tabs } = useShell();
  const called = shelf !== 'all' ? SHELF_NAMES[shelf] : space ? spaceName(space) : '';
  const [middle, large] = useLarge(called);
  if (!space) return <><Head sideOpen={sideOpen}>{null}</Head>{world.sync.status !== 'starting' && <div className="blank"><p>{t('Nothing here yet')}</p></div>}</>;
  const name = spaceName(space);
  const items = spaceMenu(world, space, { named: sideOpen, left: true });
  const rows = (over: React.ReactNode) => (
    <div className="scroll">
      {over}
      {comes ? null : shown.length || asked.length || come.length ? (
        <div className="entries" {...howListed(prefs)}>
          <Knocks knocks={come} />
          <Wants wants={asked} />
          <Jobs jobs={jobs} />
          {shelf === 'all' && isByHand(space) && tellsState(space) && !isLent(at) ? <Contents space={space} /> : <Entries posts={shown} space={space} shelf={shelf} named={come.length + asked.length + jobs.length > 0} />}
        </div>
      ) : (
        <div className="blank blank-ink">
          <Ink />
          <h2>{EMPTY[shelf] ?? t('Nothing here yet')}</h2>
          {begins && <Button kind="main" onClick={begin}>{newLabel(space)}</Button>}
          {begins && space.kind === 'site' && !posts.length && <Link to={to.settings('data')}>{t('Import')}</Link>}
        </div>
      )}
    </div>
  );
  const shelves = (['all', ...shelvesOf(space)] as Shelf[]).map((id) => ({ id, name: id === 'all' ? name : SHELF_NAMES[id], count: within(id).length + (id === 'waiting' ? knocks.length + wants.length : 0) })).filter(({ id, count }) => count || id === 'all' || id === shelf);
  const more = items.length > 0 && (
    <Pop label={name} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
      {(close) => <Menu items={items} onDone={close} />}
    </Pop>
  );
  if (narrow) {
    return (
      <>
        <Head sideOpen={false} middle={middle} end={(!tabs || items.length > 0) && <>{!tabs && <Button icon="search" label={t('Search')} onClick={openCommand} />}{more}</>} />
        {rows(
          <h1 ref={large} className="shelf">
            {shelves.length < 2 ? called : (
              <Pop label={called} button={(props) => <button type="button" {...props}><span>{called}</span><Icon name="down" small /></button>}>
                {(close) => <Menu onDone={close} items={shelves.map(({ id, name, count }, index): MenuItem => ({ id, label: name, hint: String(count), checked: shelf === id, apart: index === 1, run: () => go(to.shelf(id, at)) }))} />}
              </Pop>
            )}
          </h1>,
        )}
        {writes && shown.length + asked.length > 0 && <button type="button" className="write-new" aria-label={newLabel(space)} onClick={begin}><Icon name="compose" /></button>}
      </>
    );
  }
  return (
    <>
      <Head sideOpen={sideOpen} end={<>{more}{!sideOpen && writes && <Button icon="compose" kind="plain" shortcut={KEYS.create} className="head-new" onClick={begin}>{newLabel(space)}</Button>}</>}>
        {/* The sidebar has these, as long as it is there. */}
        {sideOpen ? <h1 className="head-title">{called}</h1> : (
          <div className="tabs" role="group" aria-label={spaceName(space)}>
            {shelves.map(({ id, name, count }) => <button key={id} type="button" aria-pressed={shelf === id} onClick={() => go(to.shelf(id, at))}>{name}<span className="tab-count">{count}</span></button>)}
          </div>
        )}
      </Head>
      {rows(null)}
    </>
  );
}
