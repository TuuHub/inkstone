import * as React from 'react';

import { authorsOf } from '../shared/model.ts';
import { t } from '../shared/words.ts';
import { newPost } from './actions.ts';
import { useShell } from './App.tsx';
import { Icon, type IconName } from './icons.tsx';
import { homeUrl, useNeeds, usePosts, useSettings, useStatus, useWorld } from './library.tsx';
import { Logo } from './Marks.tsx';
import { Face, inShelf, SHELF_NAMES } from './parts.tsx';
import { leaveSettings, Link, shelfPath, useRoute, type Section } from './route.ts';
import { findSettings, openSetting, SCOPES } from './settings.ts';
import { useSpaces, type Space } from './spaces.ts';
import { Button, composing, Keys } from './ui/ui.tsx';

const Row = ({ to, icon, name, count, current, away }: { to: string; icon?: IconName; name: string; count?: number; current?: boolean; away?: boolean }) => {
  const inside = (
    <>
      {icon && <Icon name={icon} />}
      <span className="row-label">{name}</span>
      {Boolean(count) && <span className="side-count">{count}</span>}
    </>
  );
  return away
    ? <a href={to} target="_blank" rel="noopener" className="side-row">{inside}</a>
    : <Link to={to} className="side-row" aria-current={current ? 'page' : undefined}>{inside}</Link>;
};

/** A space, and the states its posts can be in. */
function Group({ space }: { space: Space }) {
  const world = useWorld();
  const route = useRoute();
  const posts = usePosts();
  const needs = useNeeds();
  const at = route.page === 'posts' ? route.shelf : null;
  const count = (shelf: Space['shelves'][number]) => (shelf === 'waiting' ? needs.size : posts.filter((post) => inShelf(shelf, post)).length);
  // The rare ones only where there is something in them.
  const shelves = space.shelves.filter((shelf) => shelf === 'drafts' || shelf === 'published' || shelf === at || count(shelf));
  return (
    <li className="side-group">
      <Row to={shelfPath('all')} icon={space.icon} name={space.name} current={at === 'all'} />
      <Button icon="plus" label={t('New post')} onClick={() => newPost(world)} />
      <ul>{shelves.map((shelf) => <li key={shelf}><Row to={shelfPath(shelf)} name={SHELF_NAMES[shelf]} count={count(shelf)} current={at === shelf} /></li>)}</ul>
    </li>
  );
}

function Library({ onHide }: { onHide: () => void }) {
  const { library } = useWorld();
  const { openCommand, openHelp } = useShell();
  const route = useRoute();
  const settings = useSettings();
  const spaces = useSpaces();
  const [me] = authorsOf({ authors: [] }, settings);
  return (
    <>
      <div className="side-top">
        <Link to="/" className="side-name"><Logo of={settings} /><span>{settings.name}</span></Link>
        <Button icon="sidebar" label={t('Hide sidebar')} shortcut={'⌘\\'} onClick={onHide} />
      </div>
      <button type="button" className="side-search" onClick={openCommand}><Icon name="search" /><span>{t('Search')}</span><Keys of="⌘K" /></button>
      <div className="side-scroll">
        <ul>
          {spaces.map((space) => <Group key={space.id} space={space} />)}
          <li><Row to="/tags" icon="tag" name={t('Tags')} current={route.page === 'tags' || route.page === 'tag'} /></li>
          <li><Row to={homeUrl(library)} icon="globe" name={t('View site')} away /></li>
        </ul>
      </div>
      <Status />
      <ul className="side-foot">
        <li><button type="button" className="side-row" onClick={openHelp}><Icon name="help" /><span className="row-label">{t('Writing help')}</span></button></li>
        <li><Row to="/settings/look" icon="gear" name={t('Settings')} /></li>
        {me && <li><Link to="/settings/authors" className="side-row side-me"><Face of={me} size={22} /><span className="row-label">{me.name}</span></Link></li>}
      </ul>
    </>
  );
}

// Saving is a matter of course. Only what is not as it should be is said.
const STATUS = { starting: '', offline: t('Offline'), sending: '', synced: '', 'signed-out': t('Signed out') };

function Status() {
  const status = useStatus();
  return <p className="side-status" data-status={status} role="status">{STATUS[status]}</p>;
}

function Scopes({ section, onHide }: { section: Section; onHide: () => void }) {
  const [query, setQuery] = React.useState('');
  const [active, setActive] = React.useState(0);
  const found = findSettings(query);
  const at = Math.min(active, found.length - 1);
  return (
    <>
      <div className="side-top">
        <button type="button" className="side-back" onClick={leaveSettings}><Icon name="left" /><span>{t('Settings')}</span></button>
        <Button icon="sidebar" label={t('Hide sidebar')} shortcut={'⌘\\'} onClick={onHide} />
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
        ) : SCOPES.map(({ name, sections }) => (
          <section key={name}>
            <h2>{name}</h2>
            <ul>{sections.map(([id, label, icon]) => <li key={id}><Row to={`/settings/${id}`} icon={icon} name={label} current={id === section} /></li>)}</ul>
          </section>
        ))}
      </div>
      <Status />
    </>
  );
}

export function Sidebar({ onHide }: { onHide: () => void }) {
  const route = useRoute();
  return route.page === 'settings'
    ? <nav aria-label={t('Settings')}><Scopes section={route.section} onHide={onHide} /></nav>
    : <nav aria-label={t('Posts')}><Library onHide={onHide} /></nav>;
}
