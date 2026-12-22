// The manual, where it is needed: a question mark on a page opens its text
// beside it, and all of it is at /docs, also for somebody who cannot get in.

import * as React from 'react';

import { t, tongue } from '../shared/words.ts';
import { placeOf, readDoc, type Doc } from './docs.ts';
import { Icon, type IconName } from './icons.tsx';
import { Head } from './parts.tsx';
import { go, leaveDocs, Link, to, useHash } from './route.ts';
import { KEYS } from './shortcuts.ts';
import { closeShortcuts, useEscape, useShortcutsOpen } from './Shortcuts.tsx';
import { late } from './sync/renew.ts';
import { Button, composing, fadeOut, keys, Menu, NARROW, Pop, useMedia } from './ui/ui.tsx';

const FILES = import.meta.glob<string>('../../docs/{en,zh}/*.md', { query: '?raw', import: 'default' });
const fileOf = (id: string) => FILES[`../../docs/${tongue}/${id}.md`] ?? FILES[`../../docs/en/${id}.md`];

/** What there may be, in the order it is read. Those without a file are left out. */
const SHELF: { name: string; docs: [string, string, IconName][] }[] = [
  { name: t('Writing'), docs: [['start', t('Getting started'), 'home'], ['write', t('Writing'), 'pencil'], ['publish', t('Publishing'), 'upload'], ['notes', t('Notes and spaces'), 'book']] },
  { name: t('Your site'), docs: [['nextjs', 'Next.js', 'globe'], ['astro', 'Astro', 'globe'], ['hugo', 'Hugo', 'globe'], ['hexo', 'Hexo', 'globe']] },
  { name: t('Settings'), docs: [['account', t('Sign-in'), 'key'], ['people', t('People'), 'people'], ['blocks', t('Blocks'), 'block'], ['sites', t('Connection'), 'link'], ['agents', 'MCP', 'bot'], ['storage', t('Storage'), 'disk'], ['transfer', t('Import and export'), 'swap']] },
  { name: t('Server'), docs: [['install', t('Installing it'), 'lower'], ['server', t('Running it'), 'device']] },
];
const GROUPS = SHELF.map(({ name, docs }) => ({ name, docs: docs.filter(([id]) => fileOf(id)) })).filter(({ docs }) => docs.length);
export const DOCS = GROUPS.flatMap(({ docs }) => docs);
export const docTitle = (id: string): string | undefined => DOCS.find(([other]) => other === id)?.[1];

const read = new Map<string, Promise<Doc>>();
function load(id: string): Promise<Doc> {
  let doc = read.get(id);
  if (!doc) {
    const file = fileOf(id);
    doc = file ? late(file).then((source) => readDoc(source, { origin: window.location.origin, keys })) : Promise.reject(new Error('No such page'));
    read.set(id, doc);
    // Without a network it may work the next time.
    doc.catch(() => read.delete(id));
  }
  return doc;
}

function useDoc(id: string): Doc | 'missing' | null {
  const [doc, setDoc] = React.useState<{ id: string; doc: Doc | 'missing' } | null>(null);
  React.useEffect(() => {
    let current = true;
    load(id).then((doc) => current && setDoc({ id, doc }), () => current && setDoc({ id, doc: 'missing' }));
    return () => { current = false; };
  }, [id]);
  return doc?.id === id ? doc.doc : null;
}

/** The text itself. `at` is the heading to begin with. */
function Text({ id, at, onGo }: { id: string; at: string; onGo: (id: string, at: string) => void }) {
  const doc = useDoc(id);
  const box = React.useRef<HTMLElement>(null);
  React.useLayoutEffect(() => {
    if (!doc) return;
    const heading = at && box.current?.querySelector(`#${CSS.escape(at)}`);
    if (heading) heading.scrollIntoView({ block: 'start' }); else box.current?.closest('.scroll')?.scrollTo({ top: 0 });
  }, [doc, at]);
  if (doc === 'missing') return <p className="doc-none">{t('Did not load')}</p>;
  if (!doc) return null;
  return (
    <article
      ref={box}
      className="doc"
      // Written in this repository and put in when it was built.
      dangerouslySetInnerHTML={{ __html: doc.html }}
      onClick={(event) => {
        const href = event.target instanceof Element ? event.target.closest('a')?.getAttribute('href') : null;
        if (!href || !/^(?:\/docs\/|#)/u.test(href) || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        const [page, place = ''] = href.replace('/docs/', '').split('#');
        onGo(page || id, place);
      }}
    />
  );
}

// --- Beside a page ---------------------------------------------------------------------

let open: { id: string; at: string } | null = null;
const listeners = new Set<() => void>();
const set = (next: typeof open) => { open = next; for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };

export function openDoc(id: string, at = ''): void {
  closeShortcuts();
  set({ id, at: placeOf(at) });
}

/** The question mark. Nothing where there is no page to open. */
export function Ask({ of, at, onOpen }: { of: string; at?: string; onOpen?: () => void }) {
  const shown = React.useSyncExternalStore(subscribe, () => open?.id === of);
  if (!docTitle(of)) return null;
  return <Button icon="help" className="ask" label={t('Help')} aria-pressed={shown} onClick={() => { if (shown) set(null); else openDoc(of, at); onOpen?.(); }} />;
}

export function DocPanel() {
  const shown = React.useSyncExternalStore(subscribe, () => open);
  return shown ? <Beside {...shown} /> : null;
}

function Beside({ id, at }: { id: string; at: string }) {
  const panel = React.useRef<HTMLElement>(null);
  const back = React.useRef(document.activeElement);
  const guide = useShortcutsOpen();
  const close = React.useCallback(() => {
    set(null);
    if (back.current instanceof HTMLElement && back.current.isConnected) back.current.focus({ preventScroll: true });
  }, []);
  useEscape(panel, close);
  // The guide to the keys comes in the same place.
  React.useEffect(() => { if (guide) set(null); }, [guide]);
  React.useLayoutEffect(() => { const element = panel.current!; return () => fadeOut(element); }, []);
  return (
    <aside ref={panel} className="guide doc-beside" role="dialog" aria-label={docTitle(id)}>
      <div className="guide-top">
        <span className="doc-space" />
        <Button icon="out" label={t('Full page')} onClick={() => { set(null); go(to.doc(id, at)); }} />
        <Button icon="close" label={t('Close')} shortcut={KEYS.back} onClick={close} />
      </div>
      <div className="scroll" tabIndex={-1}><Text id={id} at={at} onGo={openDoc} /></div>
    </aside>
  );
}

// --- All of it -----------------------------------------------------------------------------

interface Hit { id: string; at: string; name: string; page: string }

/** Where the words are: first the headings that have them, then the texts. */
async function find(query: string): Promise<Hit[]> {
  const words = query.trim().toLowerCase();
  const all = await Promise.all(DOCS.map(async ([id, page]) => (await load(id)).parts.map((part) => ({ ...part, id, page }))));
  const has = (text: string) => text.toLowerCase().includes(words);
  const parts = all.flat();
  return [...parts.filter(({ name }) => has(name)), ...parts.filter(({ name, text }) => !has(name) && has(text))].map(({ id, at, name, page }) => ({ id, at, name: at ? name : page, page }));
}

const open_ = (hit: Pick<Hit, 'id' | 'at'>) => go(to.doc(hit.id, hit.at));

/** The list beside them. */
export function DocsList({ doc, onHide }: { doc: string; onHide?: () => void }) {
  const [query, setQuery] = React.useState('');
  const [found, setFound] = React.useState<Hit[]>([]);
  const [active, setActive] = React.useState(0);
  const words = query.trim();
  React.useEffect(() => {
    if (!words) return;
    let current = true;
    find(words).then((hits) => { if (current) { setFound(hits); setActive(0); } }, () => current && setFound([]));
    return () => { current = false; };
  }, [words]);
  const at = Math.min(active, found.length - 1);
  return (
    <>
      <div className="side-top">
        <button type="button" className="side-back" onClick={leaveDocs}><Icon name="left" /><span>{t('Docs')}</span></button>
        {onHide && <Button icon="sidebar" label={t('Hide sidebar')} shortcut={KEYS.side} onClick={onHide} />}
      </div>
      <label className="side-search">
        <Icon name="search" />
        <input
          value={query}
          placeholder={t('Search')}
          aria-label={t('Search')}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (composing(event)) return;
            if (event.key === 'ArrowDown') setActive((at + 1) % (found.length || 1));
            else if (event.key === 'ArrowUp') setActive((at - 1 + found.length) % (found.length || 1));
            else if (event.key === 'Enter' && words && found[at]) open_(found[at]);
            else if (event.key === 'Escape' && query) setQuery('');
            else return;
            event.preventDefault();
          }}
        />
      </label>
      <div className="side-scroll">
        {words ? (
          <ul>
            {found.map((hit, index) => (
              <li key={`${hit.id}#${hit.at}`}>
                <button type="button" className="side-row" data-active={index === at || undefined} onPointerMove={() => setActive(index)} onClick={() => open_(hit)}>
                  <span className="row-label">{hit.name}</span>
                  {hit.at && <span className="row-hint">{hit.page}</span>}
                </button>
              </li>
            ))}
            {!found.length && <li className="side-none">{t('No results')}</li>}
          </ul>
        ) : GROUPS.map(({ name, docs }) => (
          <section key={name}>
            <h2>{name}</h2>
            <ul>{docs.map(([id, title, icon]) => <li key={id}><Link to={to.doc(id)} className="side-row" aria-current={id === doc ? 'page' : undefined}><Icon name={icon} /><span className="row-label">{title}</span></Link></li>)}</ul>
          </section>
        ))}
      </div>
    </>
  );
}

/** `alone`: without the app around it, so without a sidebar to bring back. */
export function DocsPage({ doc, sideOpen, alone }: { doc: string; sideOpen: boolean; alone?: boolean }) {
  const at = useHash();
  const index = DOCS.findIndex(([id]) => id === doc);
  const near = index < 0 ? [] : ([[DOCS[index - 1], 'left'], [DOCS[index + 1], 'right']] as const);
  return (
    <>
      <Head sideOpen={sideOpen || Boolean(alone)}>
        {!sideOpen && (
          <Pop label={t('Docs')} button={(props) => <Button {...props}>{t('Docs')}<Icon name="down" size={12} /></Button>}>
            {(close) => <Menu onDone={close} items={GROUPS.flatMap(({ docs }, group) => docs.map(([id, label, icon], index) => ({ id, label, icon, checked: id === doc, apart: group > 0 && index === 0, run: () => go(to.doc(id)) })))} />}
          </Pop>
        )}
      </Head>
      <div className="scroll">
        <div className="doc-page">
          <Text id={doc} at={at} onGo={(id, place) => open_({ id, at: place })} />
          <nav className="doc-near" aria-label={t('Docs')}>
            {near.map(([other, side]) => other && <Link key={side} to={to.doc(other[0])} data-side={side}>{side === 'left' && <Icon name="left" />}{other[1]}{side === 'right' && <Icon name="right" />}</Link>)}
          </nav>
        </div>
      </div>
    </>
  );
}

/** For somebody who is not signed in, perhaps because they cannot. */
export function DocsDoor({ doc }: { doc: string }) {
  const narrow = useMedia(NARROW);
  return (
    <div className="app" data-side={!narrow || undefined}>
      {!narrow && <div className="side"><nav aria-label={t('Docs')}><DocsList doc={doc} /></nav></div>}
      <main className="sheet"><DocsPage alone doc={doc} sideOpen={!narrow} /></main>
    </div>
  );
}
