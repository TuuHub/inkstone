// The manual, where it is needed: a question mark on a page opens its text
// beside it, and all of it is at /docs, also for somebody who cannot get in.

import * as React from 'react';

import { plain } from '#core/shared/find.ts';
import { relay, t, tellIn, type Words } from '#core/shared/words.ts';
import { copyOf, swapCopy, useHasCopy, useTurn } from './copies.ts';
import type { Desk } from './Desk.tsx';
import { placeOf, readDoc, SHELF, toldIn, type Doc } from './docs.ts';
import { DocEnd, DocFace, Shelf, type DocLink, type Entry } from './DocsParts.tsx';
import { Head, Hide } from './Head.tsx';
import { Icon } from '#ui/icons.tsx';
import { usePrefs } from './prefs.ts';
import { go, leaveDocs, Link, to, useHash } from './route.ts';
import { useShell } from './shell.ts';
import { KEYS } from './shortcuts.ts';
import { closeShortcuts, useEscape, useShortcutsOpen } from './Shortcuts.tsx';
import { DocSign, Ring } from './signs.tsx';
import { late } from './sync/renew.ts';
import { callTab } from './tab.ts';
import { scrollerOf } from './scroll.ts';
import { Button, composing, fadeOut, keys, Menu, NARROW, Pop, say, useMedia } from './ui/ui.tsx';

const FILES = import.meta.glob<string>('../manual/{en,zh}/*.md', { query: '?raw', import: 'default' });
const fileOf = (id: string) => FILES[`../manual/${toldIn}/${id}.md`];

const GROUPS = SHELF.map(({ name, docs }) => ({ name: t(name), docs: docs.filter(([id]) => fileOf(id)).map(([id, name, icon]): Entry => [id, relay(name), icon]) })).filter(({ docs }) => docs.length);
export const DOCS = GROUPS.flatMap(({ docs }) => docs);
export const docTitle = (id: string): string | undefined => DOCS.find(([other]) => other === id)?.[1];

const DocA: DocLink = ({ doc, ...rest }) => <Link to={to.doc(doc)} {...rest} />;

const read = new Map<string, Promise<Doc>>();
/** Those that are here, to be shown without a wait. */
const here = new Map<string, Doc>();
function load(id: string): Promise<Doc> {
  let doc = read.get(id);
  if (!doc) {
    const file = fileOf(id);
    // Without its colours it can still be read.
    const colour = file && late(() => import('#core/shared/text/code.ts')).then(({ codeHtml }) => codeHtml, () => undefined);
    doc = file
      ? Promise.all([late(file), colour]).then(([source, colour]) => readDoc(source, { origin: window.location.origin, keys, colour, words: { plain: t('Plain text'), copy: t('Copy') } }))
      : Promise.reject(new Error('No such page'));
    read.set(id, doc);
    // Without a network it may work the next time.
    doc.then((text) => { if (!here.has(id)) here.set(id, text); }, () => read.delete(id));
  }
  return doc;
}

/** So that the first page is there with everything around it. */
export async function ready(id: string): Promise<void> {
  takeOver(id);
  await Promise.all([here.has(id) || load(id).catch(() => undefined), copyOf(id) && bringDesk().catch(() => undefined)]);
  if (document.querySelector('#root [data-early][aria-busy]')) early = id;
}

/** The page on which somebody pressed Edit before there was anything to hear it (public/theme.js). */
let early: string | null = null;

/** How far down somebody was in the page as it came from the server. */
let scrolled = 0;
/** The page that came so: what its reader sees of it stays until there is something to put in its place. */
let came: string | null = null;
/** The text may have come with the page, and need not be asked for again. */
function takeOver(id: string): void {
  const text = document.querySelector<HTMLElement>('#root .manual[data-of]');
  if (text?.dataset.of !== `${toldIn}/${id}`) return;
  here.set(id, { title: text.querySelector('h1')?.textContent ?? '', html: text.innerHTML, parts: [] });
  scrolled = scrollerOf(text).scrollTop;
  came = id;
}

// The editor is as large as the rest of the app, so it comes when somebody writes.
let desk: typeof Desk | null = null;
const bringDesk = async () => {
  if (!desk) {
    const module = await late(() => import('./Desk.tsx'));
    // With them from its first picture on, code does not change its colours in front of anybody.
    await module.fetchGrammars();
    desk = module.Desk;
  }
  return desk;
};

function useDoc(id: string): Doc | 'missing' | null {
  const [doc, setDoc] = React.useState<{ id: string; doc: Doc | 'missing' } | null>(null);
  React.useEffect(() => {
    if (here.has(id)) return undefined;
    let current = true;
    load(id).then((doc) => current && setDoc({ id, doc }), () => current && setDoc({ id, doc: 'missing' }));
    return () => { current = false; };
  }, [id]);
  return doc?.id === id ? doc.doc : here.get(id) ?? null;
}

/** Where in the text to begin to write, on the screen. */
export interface Spot { x: number; y: number }

/** The text itself. `at` is the heading to begin with. `onWrite`: somebody pressed on a word to write there. `placed`: where the page was last begun, so that a text that comes back stays where it is. */
function Text({ id, at, placed, onGo, onWrite }: { id: string; at: string; placed?: React.RefObject<string>; onGo: (id: string, at: string) => void; onWrite?: (spot: Spot) => void }) {
  const doc = useDoc(id);
  const box = React.useRef<HTMLElement>(null);
  React.useLayoutEffect(() => {
    if (!doc) return;
    if (!box.current) return;
    const place = `${id}#${at}`;
    if (placed?.current === place) return;
    if (placed) placed.current = place;
    const was = scrolled;
    const scroller = scrollerOf(box.current);
    scrolled = 0;
    if (was) { scroller.scrollTo({ top: was }); return; }
    const heading = at && box.current.querySelector(`#${CSS.escape(at)}`);
    if (heading) heading.scrollIntoView({ block: 'start' }); else scroller.scrollTo({ top: 0 });
  }, [doc, id, at, placed]);
  if (doc === 'missing') return <p className="doc-none">{t('Did not load')}</p>;
  if (!doc) return null;
  return (
    <article
      ref={box}
      className="prose manual ed-first"
      lang={toldIn}
      // Written in this repository and put in when it was built.
      dangerouslySetInnerHTML={{ __html: doc.html }}
      // By the time the button comes up, much of the editor is there.
      onPointerDown={onWrite && ((event) => { if (event.pointerType === 'mouse' && event.button === 0) void bringDesk().catch(() => undefined); })}
      onClick={(event) => {
        const copy = event.target instanceof Element && event.target.closest('.ed-code-head');
        if (copy) {
          if ((event.target as Element).closest('[data-copy]')) void navigator.clipboard.writeText(copy.parentElement!.querySelector('code')!.textContent).then(() => say(t('Copied')));
          return;
        }
        const href = event.target instanceof Element ? event.target.closest('a')?.getAttribute('href') : null;
        if (!href && onWrite && (event.nativeEvent as PointerEvent).pointerType === 'mouse' && window.getSelection()?.isCollapsed) { onWrite({ x: event.clientX, y: event.clientY }); return; }
        if (!href || !/^(?:\/docs\/|#)/u.test(href) || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        const [page, place = ''] = href.replace(/^\/docs\/(?:(?:en|zh)\/)?/u, '').split('#');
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

/** The question mark. Nothing where there is no page to open, or for somebody who wants none. */
export function Ask({ of, at, onOpen }: { of: string; /** The heading to begin with. */ at?: Words; onOpen?: () => void }) {
  const shown = React.useSyncExternalStore(subscribe, () => open?.id === of);
  const { asks } = usePrefs();
  if (!asks || !docTitle(of)) return null;
  return <Button icon="help" className="ask" label={t('Help')} aria-pressed={shown} onClick={() => { if (shown) set(null); else openDoc(of, at && tellIn(toldIn)(at)); onOpen?.(); }} />;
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
  const words = plain(query).trim();
  const all = await Promise.all(DOCS.map(async ([id, page]) => (await load(id)).parts.map((part) => ({ ...part, id, page }))));
  const has = (text: string) => plain(text).includes(words);
  const parts = all.flat();
  return [...parts.filter(({ name }) => has(name)), ...parts.filter(({ name, text }) => !has(name) && has(text))].map(({ id, at, name, page }) => ({ id, at, name: at ? name : page, page }));
}

const open_ = (hit: Pick<Hit, 'id' | 'at'>) => go(to.doc(hit.id, hit.at));

/** The list beside them. */
export function DocsList({ doc, alone, onHide }: { doc: string; alone?: boolean; onHide?: () => void }) {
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
        {alone
          ? <a href="/" className="side-back"><Ring /><span>{t('Inkstone docs')}</span></a>
          : <button type="button" className="side-back" onClick={leaveDocs}><Icon name="left" /><span>{t('Docs')}</span></button>}
        {onHide && <Hide onHide={onHide} />}
      </div>
      <label className="side-search">
        <Icon name="search" />
        <input
          value={query}
          placeholder={t('Search')}
          aria-label={t('Search')}
          spellCheck={false}
          autoComplete="off" data-1p-ignore=""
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
        ) : <Shelf groups={GROUPS} doc={doc} A={DocA} />}
      </div>
    </>
  );
}

/** `alone`: without the app around it, so without a sidebar to bring back. */
export function DocsPage({ doc, sideOpen, alone }: { doc: string; sideOpen: boolean; alone?: boolean }) {
  const at = useHash();
  const text = useDoc(doc);
  const title = text && text !== 'missing' ? text.title : '';
  React.useEffect(() => { if (title) callTab(title, t('Inkstone docs')); }, [title]);
  const [scroller, setScroller] = React.useState<HTMLDivElement | null>(null);

  const changed = useHasCopy(doc);
  /** Which page is written in, and where that began. */
  const [begun, setBegun] = React.useState<{ doc: string; spot?: Spot } | null>(() => (early === doc ? { doc } : null));
  React.useEffect(() => { early = null; }, []);
  const turn = useTurn(doc);
  const writes = changed || begun?.doc === doc;
  const [Desk, setDesk] = React.useState(() => desk);
  // The editor takes a few pictures to draw itself. Until it has, what was there before stays in front of it.
  const now = `${doc} ${turn}`;
  const [drawn, setDrawn] = React.useState('');
  const waits = writes && drawn !== now;
  React.useEffect(() => () => setDrawn(''), [now]);
  const kept = changed && begun?.doc !== doc;
  const placed = React.useRef('');
  React.useEffect(() => {
    if (writes && !Desk) bringDesk().then((it) => setDesk(() => it), () => { setBegun(null); say(t('Did not load'), { bad: true }); });
  }, [writes, Desk]);
  const restore = () => {
    const was = copyOf(doc);
    const to = (copy: typeof was) => { swapCopy(doc, copy); setBegun(null); };
    to(null);
    say(t('Restored'), { action: { label: t('Undo'), run: () => to(was) } });
  };

  return (
    <>
      <Head
        sideOpen={sideOpen || Boolean(alone)}
        back={useShell().tabs ? leaveDocs : undefined}
        end={(changed || !writes || waits) && (
          <>
            {changed && <Button icon="again" onClick={restore}>{t('Restore original')}</Button>}
            {(!writes || waits) && <Button kind="plain" icon="pencil" disabled={!title} aria-busy={waits || undefined} onPointerEnter={() => void bringDesk().catch(() => undefined)} onClick={() => setBegun({ doc })}>{t('Edit@text')}</Button>}
          </>
        )}
      >
        {!sideOpen && (
          <Pop label={t('Docs')} button={(props) => <Button className="glass" {...props}>{alone && <Ring size={18} />}{t('Docs')}<Icon name="down" small /></Button>}>
            {(close) => <Menu onDone={close} items={GROUPS.flatMap(({ docs }, group) => docs.map(([id, label, icon], index) => ({ id, label, icon: <DocSign doc={id} icon={icon} />, checked: id === doc, apart: group > 0 && index === 0, run: () => go(to.doc(id)) })))} />}
          </Pop>
        )}
        <span className="head-space" />
        {writes && !waits && <span className="doc-mine">{t('Only in this browser')}</span>}
      </Head>
      <div ref={setScroller} className="scroll">
        <div className="doc-page" lang={toldIn}>
          <DocFace groups={GROUPS} doc={doc} />
          <div className="doc-text" data-kept={(waits && kept && came !== doc) || undefined}>
            {(!writes || waits) && <Text id={doc} at={at} placed={placed} onGo={(id, place) => open_({ id, at: place })} onWrite={(spot) => setBegun({ doc, spot })} />}
            {writes && Desk && text && text !== 'missing' && <Desk key={now} id={doc} original={text} spot={begun?.spot} begun={begun?.doc === doc} drawn={!waits} onDrawn={() => setDrawn(now)} scroller={scroller} />}
          </div>
          <DocEnd groups={GROUPS} doc={doc} label={t('More')} A={DocA} />
        </div>
      </div>
    </>
  );
}

/** Without the app: for somebody who comes to read, or cannot sign in. */
export function DocsDoor({ doc }: { doc: string }) {
  const narrow = useMedia(NARROW);
  return (
    <div className="app" data-side={!narrow || undefined}>
      {!narrow && <div className="side"><nav aria-label={t('Docs')}><DocsList alone doc={doc} /></nav></div>}
      <main className="sheet"><DocsPage alone doc={doc} sideOpen={!narrow} /></main>
    </div>
  );
}
