import * as React from 'react';

import { authorsOf, MAIN, type Post, type Space } from '../shared/model.ts';
import { t } from '../shared/words.ts';
import { newPost, postMenu } from './actions.ts';
import { api } from './api.ts';
import { useShell } from './App.tsx';
import { DocsList } from './Docs.tsx';
import { Drawn } from './face/FacePicker.tsx';
import { Icon, type IconName } from './icons.tsx';
import { allows, homeUrl, titleOf, useNeeds, usePosts, useSettings, useStatus, useTrouble, useWorld } from './library.tsx';
import { TROUBLE } from './trouble.ts';
import { Logo } from './Marks.tsx';
import { Face, inOrder, inShelf, PostDot, SHELF_NAMES } from './parts.tsx';
import { go, leaveSettings, Link, to, useRoute, type Place, type Section, type Shelf } from './route.ts';
import { KEYS, rowKeys } from './shortcuts.ts';
import { openShortcuts } from './Shortcuts.tsx';
import { findSettings, openSetting, scopesFor } from './settings.ts';
import { drag, dragging, moveTo, nameTrouble, notesIn, openSpace, place, readName, shelvesOf, SpaceIcon, spaceName, turn, useFolds, useSpaces, type Where } from './spaces.tsx';
import { openMenu, sure } from './ui/Over.tsx';
import { Button, composing, Keys, Menu, Pop, say, type MenuItem, Unfold } from './ui/ui.tsx';

const Row = ({ to: place, icon, name, count, current }: { to: Place; icon?: IconName; name: string; count?: number; current?: boolean }) => (
  <Link to={place} className="side-row" aria-current={current ? 'page' : undefined}>
    {icon && <Icon name={icon} />}
    <span className="row-label">{name}</span>
    {Boolean(count) && <span className="side-count">{count}</span>}
  </Link>
);

/** What is being dragged can go here: `where` says how, if it may. */
function useDrop(onDrop: (id: string, where: Where) => void, whereAt: (event: React.DragEvent) => Where) {
  const [where, setWhere] = React.useState<Where | null>(null);
  return {
    'data-drop': where ?? undefined,
    onDragOver: (event: React.DragEvent) => {
      if (!dragging()) return;
      event.preventDefault();
      setWhere(whereAt(event));
    },
    onDragLeave: () => setWhere(null),
    onDrop: (event: React.DragEvent) => {
      const id = dragging();
      setWhere(null);
      if (!id) return;
      event.preventDefault();
      onDrop(id, whereAt(event));
    },
  };
}
const byHeight = (event: React.DragEvent): Where => {
  const { top, height } = event.currentTarget.getBoundingClientRect();
  const at = (event.clientY - top) / height;
  return at < 0.28 ? 'before' : at > 0.72 ? 'after' : 'in';
};

/** This many at the top of a space, or in a list of posts, and the rest a click away. */
const AT_MOST = 24;
const MOST_LISTED = 12;
const More = ({ n, to: place }: { n: number; to: Place }) => (n > 0 ? <li><Link to={place} className="side-row side-others"><span className="row-label">{t('{n} more', { n })}</span></Link></li> : null);

/** One post or note by its title. */
function Titled({ post, children }: { post: Post; children: React.ReactNode }) {
  const route = useRoute();
  const needs = useNeeds();
  const current = route.page === 'post' && route.id === post.id;
  return (
    <Link to={to.post(post.id)} className="side-row" aria-current={current ? 'page' : undefined} onDragStart={(event) => drag(event, post)}>
      {children}
      <span className="row-label">{titleOf(post)}</span>
      {needs.has(post.id) && <span className="side-dot" title={t('{by} waits for an answer', { by: needs.get(post.id)!.name })} />}
      {post.shared && <Icon name="link" size={12} />}
    </Link>
  );
}

/** Part of a site's posts. It leads to the list, and the arrow shows the titles right here. */
function List({ space, shelf, posts, current }: { space: Space; shelf: Shelf; posts: Post[]; current: boolean }) {
  const world = useWorld();
  const key = `${space.id}:${shelf}`;
  const open = useFolds().has(key) && posts.length > 0;
  return (
    <li>
      <div className="side-list">
        <Row to={to.shelf(shelf, space.id)} name={SHELF_NAMES[shelf]} count={posts.length} current={current} />
        {posts.length > 0 && <Fold open={open} always onTurn={() => turn([key])} />}
      </div>
      <Unfold open={open}>
        <ul>
          {inOrder(posts).slice(0, MOST_LISTED).map((post) => (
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

function Notes({ space, under = '' }: { space: Space; under?: string }) {
  const posts = usePosts();
  const notes = notesIn(posts, space.id, under);
  if (!notes.length) return null;
  const some = under ? notes : notes.slice(0, AT_MOST);
  return (
    <ul>
      {some.map((post) => <Note key={post.id} post={post} space={space} />)}
      <More n={notes.length - some.length} to={to.shelf('all', space.id)} />
    </ul>
  );
}

function Note({ post, space }: { post: Post; space: Space }) {
  const world = useWorld();
  const posts = usePosts();
  const open = useFolds().has(post.id);
  const inside = posts.some((other) => other.under === post.id && !other.archivedAt);
  const drop = useDrop((id, where) => { place(world, id, post, where); if (where === 'in') turn([post.id], true); }, byHeight);
  return (
    <li>
      <div className="side-note" {...rowKeys(() => postMenu(world, post), titleOf(post))} onContextMenu={(event) => openMenu(event, postMenu(world, post), titleOf(post))} {...drop}>
        <Titled post={post}><Icon name="posts" /></Titled>
        {inside && <Fold open={open} always onTurn={() => turn([post.id])} />}
        {allows(world, 'write') && <Button icon="plus" label={t('New note under it')} shortcut={KEYS.under} onClick={() => { turn([post.id], true); newPost(world, { space: space.id, under: post.id }); }} />}
      </div>
      {inside && <Unfold open={open}><Notes space={space} under={post.id} /></Unfold>}
    </li>
  );
}

const Fold = ({ open, always, onTurn }: { open: boolean; always?: boolean; onTurn: () => void }) => (
  <button type="button" className="side-fold" data-always={always || undefined} aria-expanded={open} aria-label={open ? t('Collapse') : t('Expand')} onClick={onTurn}><Icon name="right" size={12} /></button>
);

/** A space, and the states its posts can be in or the notes it holds. */
function Group({ space, naming, onName }: { space: Space; naming: boolean; onName: (id: string | null) => void }) {
  const world = useWorld();
  const { sync } = world;
  const route = useRoute();
  const posts = usePosts();
  const needs = useNeeds();
  const spaces = useSpaces();
  const folded = useFolds().has(space.id);
  const mine = posts.filter((post) => post.space === space.id);
  const at = route.page === 'posts' && route.space === space.id ? route.shelf : null;
  const within = (shelf: Exclude<Shelf, 'all'>) => mine.filter((post) => (shelf === 'waiting' ? needs.has(post.id) : inShelf(shelf, post)));
  // The rare ones only where there is something in them.
  const shelves = shelvesOf(space.kind).filter((shelf) => shelf === 'drafts' || shelf === 'published' || shelf === at || within(shelf).length);
  const notes = space.kind === 'notes';
  const label = notes ? t('New note') : t('New post');
  const begin = () => newPost(world, { space: space.id });
  const others = spaces.filter(({ id }) => id !== MAIN);
  const index = others.indexOf(space);
  const swap = (with_: Space) => { others.map((other) => (other === space ? with_ : other === with_ ? space : other)).forEach((other, order) => { if (other.order !== order + 1) sync.update('space', other.id, { order: order + 1 }); }); };
  const runs = allows(world, 'manage', true);
  const items = ([
    { id: 'new', label, icon: 'plus', keys: KEYS.create, run: begin },
    { id: 'name', label: t('Rename'), icon: 'pencil', keys: KEYS.name, run: () => onName(space.id) },
    ...(notes ? [] : [
      { id: 'see', label: t('View site'), icon: 'globe', keys: KEYS.page, apart: true, run: () => void window.open(homeUrl(world.library, space), '_blank', 'noopener') },
      { id: 'connect', label: t('Connection'), icon: 'link', run: () => go(to.settings('sites')) },
    ] satisfies MenuItem[]),
    ...(index > 0 ? [{ id: 'up', label: t('Move up'), icon: 'up', apart: true, run: () => swap(others[index - 1]!) }] satisfies MenuItem[] : []),
    ...(index >= 0 && index < others.length - 1 ? [{ id: 'down', label: t('Move down'), icon: 'lower', apart: index === 0, run: () => swap(others[index + 1]!) }] satisfies MenuItem[] : []),
    ...(space.id === MAIN ? [] : [{
      id: 'delete', label: t('Delete'), icon: 'trash', keys: KEYS.remove, danger: true, apart: true, disabled: mine.length > 0, hint: mine.length ? t('Not empty') : undefined,
      run: () => { if (at) go(to.shelf()); sync.remove('space', space.id); },
    }] satisfies MenuItem[]),
  ] satisfies MenuItem[] as MenuItem[]).filter(({ id }) => id === 'see' || (id === 'new' ? allows(world, 'write') : runs));
  const drop = useDrop((id) => { const post = posts.find((other) => other.id === id); if (post) moveTo(world, post, space); }, () => 'in');
  return (
    <li className="side-group">
      <div className="side-space" {...rowKeys(() => items, spaceName(space))} onContextMenu={(event) => openMenu(event, items, spaceName(space))} {...drop}>
        {naming ? <Naming space={space} onDone={() => onName(null)} /> : (
          <>
            <Link to={to.shelf('all', space.id)} className="side-row" aria-current={at === 'all' ? 'page' : undefined} onDoubleClick={() => { if (runs) onName(space.id); }} draggable={false}>
              <SpaceIcon space={space} /><span className="row-label">{spaceName(space)}</span>
            </Link>
            <Fold open={!folded} onTurn={() => turn([space.id])} />
            {allows(world, 'write') && <Button icon="plus" label={label} onClick={begin} />}
          </>
        )}
      </div>
      <Unfold open={!folded}>
        {notes && <Notes space={space} />}
        {shelves.length > 0 && <ul className={notes ? 'side-rest' : undefined}>{shelves.map((shelf) => <List key={shelf} space={space} shelf={shelf} posts={within(shelf)} current={at === shelf} />)}</ul>}
      </Unfold>
    </li>
  );
}

/** Its name where it stands. An emoji in front becomes its mark. */
function Naming({ space, onDone }: { space: Space; onDone: () => void }) {
  const world = useWorld();
  const left = React.useRef(false);
  const [bad, setBad] = React.useState<string | null>(null);
  /** `stay`: with a name that will not do, there is another try. */
  const save = (text: string, stay: boolean) => {
    if (left.current) return;
    const { icon, name: typed } = readName(text);
    // Only the first site can do without one.
    const name = typed || (space.id === MAIN ? '' : space.name);
    const trouble = nameTrouble(world, space, name);
    if (trouble && stay) { setBad(trouble); return; }
    left.current = true;
    if (trouble) say(trouble, { bad: true });
    else if (name !== space.name || icon !== space.icon) world.sync.update('space', space.id, { name, icon });
    onDone();
  };
  return (
    <label className="side-row side-naming" data-bad={bad ? '' : undefined}>
      <SpaceIcon space={space} />
      <input
        autoFocus
        defaultValue={[space.icon, space.name].filter(Boolean).join(' ')}
        placeholder={spaceName({ ...space, name: '' })}
        aria-label={t('Name')}
        maxLength={80}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={bad ? true : undefined}
        onFocus={(event) => event.target.select()}
        onChange={() => setBad(null)}
        onBlur={(event) => save(event.target.value, false)}
        onKeyDown={(event) => {
          if (composing(event)) return;
          if (event.key === 'Enter') save(event.currentTarget.value, true);
          if (event.key === 'Escape') { left.current = true; onDone(); }
        }}
      />
      {bad && <span className="line-bad" role="alert">{bad}</span>}
    </label>
  );
}

function Library({ onHide }: { onHide: () => void }) {
  const world = useWorld();
  const { library } = world;
  const posts = usePosts();
  const [naming, setNaming] = React.useState<string | null>(null);
  const { openCommand, openHelp } = useShell();
  const route = useRoute();
  const settings = useSettings();
  const spaces = useSpaces();
  const begin = (kind: Space['kind']) => setNaming(openSpace(world, kind));
  // The way to the note that is open is open too.
  const open = route.page === 'post' ? route.id : null;
  React.useEffect(() => {
    const over: string[] = [];
    for (let up = posts.find(({ id }) => id === open)?.under; up && !over.includes(up); up = posts.find(({ id }) => id === up)?.under) over.push(up);
    turn(over, true);
    // Only when another is opened, or has just arrived: it can be folded again after that.
  }, [open, posts.some(({ id }) => id === open)]);
  const [first] = authorsOf({ authors: [] }, settings);
  // Whoever is signed in, with the picture they have as an author.
  const { person } = library;
  const me = person ? { name: person.name, avatar: settings.authors.find(({ name }) => name === person.name)?.avatar ?? '' } : first;
  return (
    <>
      <div className="side-top">
        <Link to={to.shelf()} className="side-name"><Logo of={settings} /><span>{settings.name}</span></Link>
        <Button icon="sidebar" label={t('Hide sidebar')} shortcut={KEYS.side} onClick={onHide} />
      </div>
      <button type="button" className="side-search" onClick={openCommand}><Icon name="search" /><span>{t('Search')}</span><Keys of={KEYS.commands} /></button>
      <div className="side-scroll">
        <ul>
          {spaces.map((space) => <Group key={space.id} space={space} naming={naming === space.id} onName={setNaming} />)}
          {allows(world, 'manage', true) && <li>
            <Pop label={t('New space')} placement="bottom-start" button={(props) => <button type="button" className="side-row side-new" {...props}><Icon name="plus" /><span className="row-label">{t('New space')}</span></button>}>
              {(close) => (
                <Menu
                  onDone={close}
                  items={[
                    { id: 'notes', label: t('Notes'), icon: 'book', hint: t('Stays in here'), run: () => begin('notes') },
                    { id: 'site', label: t('Site@kind'), icon: 'posts', hint: t('Goes out to readers'), run: () => begin('site') },
                  ]}
                />
              )}
            </Pop>
          </li>}
        </ul>
        <ul className="side-more">
          <li><Row to={to.tags()} icon="tag" name={t('Tags')} current={route.page === 'tags' || route.page === 'tag'} /></li>
          <li><a href={homeUrl(library, spaces.find(({ id }) => id === MAIN))} target="_blank" rel="noopener" className="side-row"><Icon name="globe" /><span className="row-label">{t('View site')}</span></a></li>
        </ul>
      </div>
      <Status />
      {library.demo && <OwnCopy hours={library.demo.hours} />}
      <ul className="side-foot">
        <li>
          <Pop label={t('Help')} placement="top-start" button={(props) => <button type="button" className="side-row" {...props}><Icon name="help" /><span className="row-label">{t('Help')}</span></button>}>
            {(close) => (
              <Menu
                onDone={close}
                items={[
                  { id: 'docs', label: t('Docs'), icon: 'book', run: () => go(to.doc()) },
                  { id: 'writing', label: t('Writing help'), icon: 'text', keys: KEYS.help, run: openHelp },
                  { id: 'shortcuts', label: t('Shortcuts'), icon: 'keyboard', keys: KEYS.guide, run: openShortcuts },
                ]}
              />
            )}
          </Pop>
        </li>
        <li><Row to={to.settings()} icon="gear" name={t('Settings')} /></li>
        {me && <li><Link to={to.settings('account')} className="side-row side-me">{person && !me.avatar ? <Drawn face={person.face} size={22} /> : <Face of={me} size={22} />}<span className="row-label">{me.name}</span></Link></li>}
      </ul>
    </>
  );
}

// Saving is a matter of course. Only what is not as it should be is said.
const STATUS = { starting: '', offline: t('Offline'), sending: '', synced: '', 'signed-out': t('Signed out') };

function Status() {
  const status = useStatus();
  const trouble = useTrouble();
  return <p className="side-status" data-status={trouble ?? status} role="status">{trouble ? TROUBLE[trouble]() : STATUS[status]}</p>;
}

/** Of a demo, which every visitor has to themselves. */
function OwnCopy({ hours }: { hours: number }) {
  const { sync } = useWorld();
  const again = async () => {
    if (!await sure(t('Start over?'), t('Start over'), t('What you wrote here will be deleted'))) return;
    await api.dropDemo().then(() => sync.signOut()).then(() => {
      localStorage.removeItem('library');
      window.location.assign('/');
    }, () => say(t('That did not work, try again'), { bad: true }));
  };
  return (
    <div className="side-demo">
      <p>{t('A copy of your own, deleted once you are away for {n} hour|A copy of your own, deleted once you are away for {n} hours', { n: hours })}</p>
      <button type="button" onClick={() => void again()}>{t('Start over')}</button>
    </div>
  );
}

function Scopes({ section, onHide }: { section: Section; onHide: () => void }) {
  const [query, setQuery] = React.useState('');
  const [active, setActive] = React.useState(0);
  const world = useWorld();
  const found = findSettings(world, query);
  const at = Math.min(active, found.length - 1);
  return (
    <>
      <div className="side-top">
        <button type="button" className="side-back" onClick={leaveSettings}><Icon name="left" /><span>{t('Settings')}</span></button>
        <Button icon="sidebar" label={t('Hide sidebar')} shortcut={KEYS.side} onClick={onHide} />
      </div>
      <label className="side-search">
        <Icon name="search" />
        <input
          value={query}
          placeholder={t('Search settings')}
          aria-label={t('Search settings')}
          spellCheck={false}
          autoComplete="off"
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
      <div className="side-scroll">
        {query.trim() ? (
          <ul>
            {found.map((entry, index) => (
              <li key={`${entry.section}:${entry.name}`}>
                <button type="button" className="side-row" data-active={index === at || undefined} onPointerMove={() => setActive(index)} onClick={() => openSetting(entry)}>
                  <Icon name={entry.icon} /><span className="row-label">{entry.name}</span>
                </button>
              </li>
            ))}
            {!found.length && <li className="side-none">{t('No results')}</li>}
          </ul>
        ) : scopesFor(world).map(({ name, sections }) => (
          <section key={name}>
            <h2>{name}</h2>
            <ul>{sections.map(([id, label, icon]) => <li key={id}><Row to={to.settings(id)} icon={icon} name={label} current={id === section} /></li>)}</ul>
          </section>
        ))}
      </div>
      <Status />
    </>
  );
}

export function Sidebar({ onHide }: { onHide: () => void }) {
  const route = useRoute();
  if (route.page === 'docs') return <nav aria-label={t('Docs')}><DocsList doc={route.doc} onHide={onHide} /></nav>;
  return route.page === 'settings'
    ? <nav aria-label={t('Settings')}><Scopes section={route.section} onHide={onHide} /></nav>
    : <nav aria-label={t('Posts')}><Library onHide={onHide} /></nav>;
}
