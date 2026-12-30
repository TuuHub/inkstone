import * as React from 'react';

import { authorsOf, hasSteps, isByHand, isLent, LENT, MAIN, type Post, type Space } from '#core/shared/model.ts';
import { HOME } from '#core/shared/version.ts';
import { t } from '#core/shared/words.ts';
import { newPost, postMenu } from './actions.ts';
import { api } from './api.ts';
import { useShell } from './shell.ts';
import { DocsList } from './Docs.tsx';
import { Portrait } from './face/FacePicker.tsx';
import { Hide } from './Head.tsx';
import { Icon, type IconName } from '#ui/icons.tsx';
import { allows, homeUrl, titleOf, useKeptPosts, usePosts, useSettings, useToday, useWorld } from './library.tsx';
import { Logo } from './Marks.tsx';
import { useKnocks } from './Knocks.tsx';
import { inShort, useNeeds } from './Waiting.tsx';
import { useWants } from './Wants.tsx';
import { byDay, Face, inOrder, inShelf, PostDot, SHELF_NAMES } from './parts.tsx';
import { go, leaveSettings, Link, to, useRoute, type Place, type Section, type Shelf } from './route.ts';
import { KEYS, rowKeys } from './shortcuts.ts';
import { forgetPlaces } from './places.ts';
import { forgetPrefs, turn, usePrefs, useTurned } from './prefs.ts';
import { openReport } from './Report.tsx';
import { openShortcuts } from './Shortcuts.tsx';
import { findSettings, openSetting, scopesFor, SECTION_NAMES } from './settings.ts';
import { newLabel, spaceMenu } from './SpaceMenu.ts';
import { arrange, byHeight, drag, dragSpace, moveTo, nameSpace, nameTrouble, notesIn, openSpace, place, readName, shelvesOf, SpaceIcon, spaceName, STARTS, useDrop, useNamed, useSpaces } from './spaces.tsx';
import { useTrash } from './Trash.tsx';
import { Emojis } from '#ui/Emojis.tsx';
import { openMenu, sure } from '#ui/Over.tsx';
import { Button, composing, Keys, Menu, NARROW, Pop, say, signOf, tip, Unfold, useMedia } from './ui/ui.tsx';

const Row = ({ to: place, icon, name, count, current }: { to: Place; icon?: IconName; name: string; count?: number; current?: boolean }) => (
  <Link to={place} className="side-row" aria-current={current ? 'page' : undefined}>
    {icon && <Icon name={icon} />}
    <span className="row-label">{name}</span>
    {Boolean(count) && <span className="side-count">{count}</span>}
  </Link>
);

/** This many at the top of a space, or in a list of posts, and the rest a click away. */
const AT_MOST = 24;
const MOST_LISTED = 12;
const More = ({ n, to: place }: { n: number; to: Place }) => (n > 0 ? <li><Link to={place} className="side-row side-others"><span className="row-label">{t('{n} more', { n })}</span></Link></li> : null);

/** One by its title. */
function Titled({ post, children }: { post: Post; children: React.ReactNode }) {
  const route = useRoute();
  const needs = useNeeds();
  const current = route.page === 'post' && route.id === post.id;
  return (
    <Link to={to.post(post.id)} className="side-row" aria-current={current ? 'page' : undefined} onDragStart={(event) => drag(event, post)}>
      {children}
      <span className="row-label" lang={post.lang}>{titleOf(post)}</span>
      {needs.has(post.id) && <span className="side-dot" {...signOf(needs.get(post.id)!.map(inShort).join('\n'))} />}
      {post.shared && <Icon name="link" small />}
    </Link>
  );
}

/** Part of what is in a space. It leads to the list, and the arrow shows the titles right here. */
function List({ space, shelf, posts, more = 0, current }: { space: Space; shelf: Shelf; posts: Post[]; /** Of what is no post. */ more?: number; current: boolean }) {
  const world = useWorld();
  const key = `${space.id}:${shelf}`;
  const open = useTurned(key) && posts.length > 0;
  return (
    <li>
      <div className="side-list">
        <Row to={to.shelf(shelf, space.id)} name={SHELF_NAMES[shelf]} count={posts.length + more} current={current} />
        {posts.length > 0 && <Fold open={open} always onTurn={() => turn([key])} />}
      </div>
      <Unfold open={open}>
        <ul>
          {inOrder(posts, hasSteps(space)).slice(0, MOST_LISTED).map((post) => (
            <li key={post.id} {...rowKeys(() => postMenu(world, post), titleOf(post))} onContextMenu={(event) => openMenu(event, postMenu(world, post), titleOf(post))}>
              <Titled post={post}><PostDot post={post} /></Titled>
            </li>
          ))}
          <More n={posts.length - MOST_LISTED} to={to.shelf(shelf, space.id)} />
        </ul>
      </Unfold>
    </li>
  );
}

/** What somebody put in order, the way it lies there. */
function Tree({ space, under = '' }: { space: Space; under?: string }) {
  const posts = usePosts();
  const here = notesIn(posts, space.id, under);
  if (!here.length) return null;
  const some = under ? here : here.slice(0, AT_MOST);
  return (
    <ul>
      {some.map((post) => <Branch key={post.id} post={post} space={space} />)}
      <More n={here.length - some.length} to={to.shelf('all', space.id)} />
    </ul>
  );
}

function Branch({ post, space }: { post: Post; space: Space }) {
  const world = useWorld();
  const posts = usePosts();
  const open = useTurned(post.id);
  const inside = posts.some((other) => other.under === post.id && !other.archivedAt);
  const drop = useDrop((id, where) => { void place(world, id, post, where); if (where === 'in') turn([post.id], true); }, byHeight);
  return (
    <li>
      <div className="side-note" {...rowKeys(() => postMenu(world, post), titleOf(post))} onContextMenu={(event) => openMenu(event, postMenu(world, post), titleOf(post))} {...drop}>
        <Titled post={post}><PostDot post={post} /></Titled>
        {inside && <Fold open={open} always onTurn={() => turn([post.id])} />}
        {allows(world, 'write', space.id) && <Button icon="plus" label={t('New page under it')} shortcut={KEYS.under} onClick={() => { turn([post.id], true); newPost(world, { space: space.id, under: post.id }); }} />}
      </div>
      {inside && <Unfold open={open}><Tree space={space} under={post.id} /></Unfold>}
    </li>
  );
}

/** What stays in here by its day: the latest of it, without a step in between. */
function Latest({ space, posts }: { space: Space; posts: Post[] }) {
  const world = useWorld();
  const mine = byDay(posts.filter((post) => !post.archivedAt));
  if (!mine.length) return null;
  return (
    <ul>
      {mine.slice(0, MOST_LISTED).map((post) => (
        <li key={post.id}>
          <div className="side-note" {...rowKeys(() => postMenu(world, post), titleOf(post))} onContextMenu={(event) => openMenu(event, postMenu(world, post), titleOf(post))}>
            <Titled post={post}><PostDot post={post} /></Titled>
          </div>
        </li>
      ))}
      <More n={mine.length - MOST_LISTED} to={to.shelf('all', space.id)} />
    </ul>
  );
}

const Fold = ({ open, always, onTurn }: { open: boolean; always?: boolean; onTurn: () => void }) => (
  <button type="button" className="side-fold" data-always={always || undefined} aria-expanded={open} aria-label={open ? t('Collapse') : t('Expand')} onClick={onTurn}><Icon name="right" small /></button>
);

/** A space, and what is in it: by its order, or by the states its posts can be in. */
function Group({ space }: { space: Space }) {
  const world = useWorld();
  const route = useRoute();
  const posts = usePosts();
  const needs = useNeeds();
  const asked = useKnocks(space.id).length + useWants(space.id).length;
  const folded = useTurned(space.id);
  const naming = useNamed() === space.id;
  const mine = posts.filter((post) => post.space === space.id);
  const today = useToday();
  const at = route.page === 'posts' && route.space === space.id ? route.shelf : null;
  const within = (shelf: Exclude<Shelf, 'all'>) => mine.filter((post) => (shelf === 'waiting' ? needs.has(post.id) : inShelf(shelf, post, today)));
  // The rare ones only where there is something in them.
  const { hidden } = usePrefs();
  const shelves = shelvesOf(space).filter((shelf) => !hidden.includes(shelf)).filter((shelf) => shelf === 'drafts' || shelf === 'published' || shelf === at || within(shelf).length > 0 || (shelf === 'waiting' && asked > 0));
  const items = spaceMenu(world, space, { left: at !== null });
  const drop = useDrop((id) => { const post = posts.find((other) => other.id === id); if (post) void moveTo(world, post, space); }, () => 'in');
  const whole = useSpaces().filter(({ id }) => !isLent(id) && !hidden.includes(id));
  const runs = allows(world, 'manage', 'all');
  // Over all of it, as it can be long. Where it lies already there is nothing to do.
  const sort = useDrop((id, where) => { if (where !== 'in') arrange(world, id, space.id, where); }, (event, id) => {
    const { top, height } = event.currentTarget.getBoundingClientRect();
    const where = event.clientY - top < height / 2 ? 'before' : 'after';
    const at = whole.findIndex((other) => other.id === space.id);
    return id === space.id || whole[at + (where === 'before' ? -1 : 1)]?.id === id ? null : where;
  }, 'space');
  const titles = isByHand(space) ? <Tree space={space} /> : space.kind === 'notes' && <Latest space={space} posts={mine} />;
  return (
    <li className="side-group" style={{ '--room': `room-${space.id}` } as React.CSSProperties} {...sort}>
      <div className="side-space" {...rowKeys(() => items, spaceName(space))} onContextMenu={(event) => openMenu(event, items, spaceName(space))} {...drop}>
        {naming ? <Naming space={space} onDone={() => nameSpace(null)} /> : (
          <>
            <Link to={to.shelf('all', space.id)} className="side-row" aria-current={at === 'all' ? 'page' : undefined} onDoubleClick={() => { if (runs) nameSpace(space.id); }} draggable={runs} onDragStart={(event) => dragSpace(event, space)}>
              <SpaceIcon space={space} /><span className="row-label">{spaceName(space)}</span>{space.shared && <Icon name="link" small />}
            </Link>
            <Fold open={!folded} onTurn={() => turn([space.id])} />
            {allows(world, 'write', space.id) && <Button icon="plus" label={newLabel(space)} onClick={() => newPost(world, { space: space.id })} />}
          </>
        )}
      </div>
      <Unfold open={!folded}>
        {titles}
        {shelves.length > 0 && <ul className={titles ? 'side-rest' : undefined}>{shelves.map((shelf) => <List key={shelf} space={space} shelf={shelf} posts={within(shelf)} more={shelf === 'waiting' ? asked : 0} current={at === shelf} />)}</ul>}
      </Unfold>
    </li>
  );
}

/** What was shared one by one, by itself: whoever sees it is not told where it is kept. */
function Shared({ posts }: { posts: Post[] }) {
  const route = useRoute();
  const folded = useTurned(LENT.notes);
  const at = posts[0]!.space;
  const spaces = useSpaces();
  return (
    <li className="side-group" style={{ '--room': 'room-lent' } as React.CSSProperties}>
      <div className="side-space">
        <Link to={to.shelf('all', at)} className="side-row" aria-current={route.page === 'posts' && isLent(route.space) ? 'page' : undefined} draggable={false}><Icon name="people" /><span className="row-label">{t('Shared with you')}</span></Link>
        <Fold open={!folded} onTurn={() => turn([LENT.notes])} />
      </div>
      <Unfold open={!folded}>
        <ul>{posts.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, AT_MOST).map((post) => <Branch key={post.id} post={post} space={spaces.find(({ id }) => id === post.space)!} />)}</ul>
      </Unfold>
    </li>
  );
}

const MARKS = ['📝', '📌', '📚', '📰', '💡', '🌱', '🍃', '☕', '🎧', '📷', '🎬', '🎨', '✈️', '🏠', '💼', '🧪', '🛠️', '💬', '⭐', '❤️', '🌙', '🌧️', '🌊', '🔒'];

/** Its name where it stands, and its mark beside it, which is changed by itself. An emoji typed in front of the name becomes the mark. */
export function Naming({ space, onDone }: { space: Space; onDone: () => void }) {
  const world = useWorld();
  const route = useRoute();
  const left = React.useRef(false);
  const field = React.useRef<HTMLInputElement>(null);
  const [bad, setBad] = React.useState<string | null>(null);
  const [marking, setMarking] = React.useState(false);
  /** `stay`: with a name that will not do, there is another try. */
  const save = (text: string, stay: boolean) => {
    if (left.current) return;
    const { icon: typedIcon, name: typed } = readName(text);
    const icon = typedIcon || space.icon;
    // Only the first site can do without one.
    const name = typed || (space.id === MAIN ? '' : space.name);
    const trouble = nameTrouble(world, space, name);
    if (trouble && stay) { setBad(trouble); return; }
    left.current = true;
    if (trouble) say(trouble, { bad: true });
    else if (name !== space.name || icon !== space.icon) world.sync.update('space', space.id, { name, icon });
    onDone();
  };
  const mark = (open: boolean) => { setMarking(open); if (!open) field.current?.focus(); };
  return (
    <div className="side-row side-naming" aria-current={(route.page === 'posts' && route.space === space.id && route.shelf === 'all') || undefined} data-bad={bad ? '' : undefined}>
      <Pop label={t('Icon')} className="marks" open={marking} onOpen={mark} button={(props) => (
        <button type="button" className="side-mark" aria-label={t('Icon')} onMouseDown={(event) => event.preventDefault()} {...props}><SpaceIcon space={space} /></button>
      )}>
        {(close) => <Emojis of={MARKS} value={space.icon} onPick={(icon) => world.sync.update('space', space.id, { icon })} onDone={close} />}
      </Pop>
      <input
        ref={field}
        autoFocus
        defaultValue={space.name}
        placeholder={spaceName({ ...space, name: '' })}
        aria-label={t('Name')}
        maxLength={80}
        spellCheck={false}
        autoComplete="off" data-1p-ignore=""
        aria-invalid={bad ? true : undefined}
        onFocus={(event) => event.target.select()}
        onChange={() => setBad(null)}
        // Choosing a mark is a part of it.
        onBlur={(event) => { if (!marking) save(event.target.value, false); }}
        onKeyDown={(event) => {
          if (composing(event)) return;
          if (event.key === 'Enter') save(event.currentTarget.value, true);
          if (event.key === 'Escape') { left.current = true; onDone(); }
        }}
      />
      {bad && <span className="line-bad" role="alert">{bad}</span>}
    </div>
  );
}

/** What one can begin as. It is there with that name, which can be changed right away. */
export function NewSpace({ button }: { button: React.ComponentProps<typeof Pop>['button'] }) {
  const world = useWorld();
  return (
    <Pop label={t('New space')} placement="bottom-start" button={button}>
      {(close) => <Menu onDone={close} items={STARTS.map(({ id, name, icon, set }) => ({ id, label: name, icon, run: () => nameSpace(openSpace(world, name, set)) }))} />}
    </Pop>
  );
}

function Library({ onHide }: { onHide: () => void }) {
  const world = useWorld();
  const { library } = world;
  const posts = usePosts();
  const { openCommand, openHelp, tabs } = useShell();
  const route = useRoute();
  const trash = useTrash();
  const [templates, snippets] = [useKeptPosts('template'), useKeptPosts('snippet')];
  const settings = useSettings();
  const spaces = useSpaces();
  // The way to the one that is open is open too.
  const open = route.page === 'post' ? route.id : null;
  React.useEffect(() => {
    const over: string[] = [];
    for (let up = posts.find(({ id }) => id === open)?.under; up && !over.includes(up); up = posts.find(({ id }) => id === up)?.under) over.push(up);
    turn(over, true);
    // Only when another is opened, or has just arrived: it can be folded again after that.
  }, [open, posts.some(({ id }) => id === open)]);
  const [first] = authorsOf({ authors: [] }, settings);
  const { hidden, opens } = usePrefs();
  const shows = (id: string) => !hidden.includes(id);
  const whole = spaces.filter(({ id }) => !isLent(id));
  const lent = posts.filter((post) => isLent(post.space) && spaces.some(({ id }) => id === post.space));
  const { person } = library;
  const me = person ?? first;
  // Where there is a bar at the foot, they are the line at the top.
  const glass = tabs ? 'glass' : '';
  return (
    <>
      <div className="side-top">
        <Link to={opens === 'spaces' ? to.spaces() : to.shelf()} className="side-name"><Logo of={settings} /><span>{settings.name}</span></Link>
        <Button icon="unfold" label={t('All spaces')} shortcut={KEYS.spaces} onClick={() => go(to.spaces())} />
        <Hide onHide={onHide} />
      </div>
      <button type="button" className="side-search" onClick={openCommand}><Icon name="search" /><span>{t('Search')}</span><Keys of={KEYS.commands} /></button>
      <div className="side-scroll">
        <ul>
          {lent.length > 0 && <Shared posts={lent} />}
          {whole.filter(({ id }) => shows(id)).map((space) => <Group key={space.id} space={space} />)}
          {allows(world, 'manage', 'all') && <li>
            <NewSpace button={(props) => <button type="button" className="side-row side-new" {...props}><Icon name="plus" /><span className="row-label">{t('New space')}</span></button>} />
          </li>}
        </ul>
        <ul className="side-more">
          {whole.length > 0 && shows('tags') && <li><Row to={to.tags()} icon="tag" name={t('Tags')} current={route.page === 'tags' || route.page === 'tag'} /></li>}
          {(templates.length + snippets.length > 0 || route.page === 'templates') && shows('templates') && <li><Row to={to.templates()} icon="template" name={t('Templates')} current={route.page === 'templates'} /></li>}
          {(trash.length > 0 || route.page === 'trash') && shows('trash') && <li><Row to={to.trash()} icon="trash" name={t('Trash')} current={route.page === 'trash'} /></li>}
          {shows('site') && <li><a href={homeUrl(library, spaces.find(({ id }) => id === MAIN))} target="_blank" rel="noopener" className="side-row"><Icon name="globe" /><span className="row-label">{t('View site')}</span></a></li>}
        </ul>
      </div>
      {library.demo && <OwnCopy hours={library.demo.hours} />}
      <div className="side-foot">
        {me && <Link to={to.settings('account')} className={`side-row side-me ${glass}`} aria-label={me.name}>{person ? <Portrait look={library.faces?.[person.id] ?? person.avatar} size={22} /> : <Face of={first!} size={22} />}<span className="row-label">{me.name}</span></Link>}
        <span className={`side-keys ${glass}`}>
          {shows('github') && <Button icon="github" label="GitHub" onClick={() => void window.open(HOME, '_blank', 'noopener')} />}
          <Pop label={t('Help')} placement="top-end" button={(props) => <Button icon="help" label={t('Help')} {...props} />}>
            {(close) => (
              <Menu
                onDone={close}
                items={[
                  { id: 'docs', label: t('Docs'), icon: 'book', run: () => go(to.doc()) },
                  { id: 'writing', label: t('Writing help'), icon: 'text', keys: KEYS.help, run: openHelp },
                  { id: 'shortcuts', label: t('Shortcuts'), icon: 'keyboard', keys: KEYS.guide, run: openShortcuts },
                  { id: 'report', label: t('Report a problem'), icon: 'comment', apart: true, run: () => openReport() },
                ]}
              />
            )}
          </Pop>
          <Button icon="gear" label={t('Settings')} onClick={() => go(to.settings())} />
        </span>
      </div>
    </>
  );
}

/** Of a demo, which every visitor has to themselves. */
function OwnCopy({ hours }: { hours: number }) {
  const { sync } = useWorld();
  const again = async () => {
    if (!await sure(t('Start over?'), t('Start over'), t('What you wrote here will be deleted'))) return;
    await api.dropDemo().then(() => sync.signOut()).then(() => {
      localStorage.removeItem('library');
      forgetPrefs();
      forgetPlaces();
      window.location.assign('/');
    }, () => say(t('Failed, try again'), { bad: true }));
  };
  return (
    <div className="side-demo">
      <Icon name="clock" />
      <p {...tip(t('A copy of your own, deleted once you are away for {n} hour|A copy of your own, deleted once you are away for {n} hours', { n: hours }))}>{t('Demo, kept {n} hour|Demo, kept {n} hours', { n: hours })}</p>
      <Button icon="again" label={t('Start over')} onClick={() => void again()} />
    </div>
  );
}

function Scopes({ section, onHide }: { section: Section; onHide: () => void }) {
  const world = useWorld();
  return (
    <>
      <div className="side-top">
        <button type="button" className="side-back" onClick={leaveSettings}><Icon name="left" /><span>{t('Settings')}</span></button>
        <Hide onHide={onHide} />
      </div>
      <FindSetting shown={(list) => <div className="side-scroll">{list}</div>}>
        {scopesFor(world).map(({ name, sections }) => (
          <section key={name}>
            <h2>{name}</h2>
            <ul>{sections.map(([id, label, icon]) => <li key={id}><Row to={to.settings(id)} icon={icon} name={label} current={id === section} /></li>)}</ul>
          </section>
        ))}
      </FindSetting>
    </>
  );
}

/** Finds a setting by name. Until something is written, what is in it is shown. */
export function FindSetting({ shown, children }: { shown: (list: React.ReactNode) => React.ReactNode; children: React.ReactNode }) {
  const [query, setQuery] = React.useState('');
  const [active, setActive] = React.useState(0);
  const found = findSettings(useWorld(), query);
  const at = Math.min(active, found.length - 1);
  return (
    <>
      <label className="side-search">
        <Icon name="search" />
        <input
          value={query}
          placeholder={t('Search settings')}
          aria-label={t('Search settings')}
          spellCheck={false}
          autoComplete="off" data-1p-ignore=""
          onChange={(event) => { setQuery(event.target.value); setActive(0); }}
          onKeyDown={(event) => {
            if (composing(event)) return;
            if (event.key === 'ArrowDown') setActive((at + 1) % (found.length || 1));
            else if (event.key === 'ArrowUp') setActive((at - 1 + found.length) % (found.length || 1));
            else if (event.key === 'Enter' && found[at]) openSetting(found[at]);
            else if (event.key === 'Escape' && query) setQuery('');
            else return;
            event.preventDefault();
          }}
        />
      </label>
      {shown(query.trim() ? (
        <ul>
          {found.map((entry, index) => (
            <li key={`${entry.section}:${entry.name}`}>
              <button type="button" className="side-row" data-active={index === at || undefined} onPointerMove={() => setActive(index)} onClick={() => openSetting(entry)}>
                <Icon name={entry.icon} /><span className="row-label">{entry.name}</span>{entry.name !== SECTION_NAMES[entry.section] && <small>{SECTION_NAMES[entry.section]}</small>}
              </button>
            </li>
          ))}
          {!found.length && <li className="side-none">{t('No results')}</li>}
        </ul>
      ) : children)}
    </>
  );
}

export function Sidebar({ onHide }: { onHide: () => void }) {
  const route = useRoute();
  const narrow = useMedia(NARROW);
  if (route.page === 'docs') return <nav aria-label={t('Docs')}><DocsList doc={route.doc} onHide={onHide} /></nav>;
  // On a phone the settings are a page that lists them, and this is not in the way to it.
  return route.page === 'settings' && !narrow
    ? <nav aria-label={t('Settings')}><Scopes section={route.section ?? 'look'} onHide={onHide} /></nav>
    : <nav aria-label={t('Posts')}><Library onHide={onHide} /></nav>;
}
