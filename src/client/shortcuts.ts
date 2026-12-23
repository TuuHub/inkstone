// What can be done from the keyboard. Every shortcut is written down once, here:
// the menus, the tooltips and the guide all read it from this list.
//
// A single letter works on what the pointer or the focus is on, and only while
// nothing is being typed. `G D` is one key and then the other.

import * as React from 'react';

import { t } from '#core/shared/words.ts';
import type { MenuItem } from './ui/ui.tsx';

export const KEYS = {
  commands: '⌘K', search: '/', guide: '?', help: '⌘/', side: '⌘\\', properties: '⌘.', back: 'Esc', create: 'C',
  all: 'G A', waiting: 'G W', drafts: 'G D', published: 'G P', tags: 'G T', settings: 'G S',
  down: '↓', up: '↑', open: '↵', tab: '⌘↵', write: '↵', name: 'R', under: '⇧C',
  copy: 'L', page: 'V', history: 'H', export: '⇧E', pin: 'P', unlisted: 'U', move: 'M', status: 'S', defer: 'D',
  find: '⌘F', preview: '⌘⇧E', publish: '⌘⇧P', unpublish: '⇧U', archive: 'A', remove: '⌘⌫',
} as const;

export interface Told { label: string; keys: string[]; words?: string }
export interface Part { id: 'app' | 'go' | 'post' | 'text'; name: string; list: Told[] }

/** All of them, as the guide shows them. */
export const PARTS: Part[] = [
  { id: 'app', name: t('Everywhere'), list: [
    { label: t('Search posts and actions'), keys: [KEYS.commands, KEYS.search], words: 'search command sousuo mingling' },
    { label: t('Shortcuts'), keys: [KEYS.guide], words: 'shortcut keyboard kuaijiejian' },
    { label: t('Writing help'), keys: [KEYS.help], words: 'help syntax markdown yufa bangzhu' },
    { label: t('New post or note'), keys: [KEYS.create], words: 'new create xin' },
    { label: t('Sidebar'), keys: [KEYS.side], words: 'sidebar cebianlan' },
    { label: t('Back'), keys: [KEYS.back], words: 'back leave fanhui' },
  ] },
  { id: 'go', name: t('Go to'), list: [
    { label: t('All posts'), keys: [KEYS.all], words: 'all go quanbu' },
    { label: t('For you'), keys: [KEYS.waiting], words: 'waiting go' },
    { label: t('Drafts'), keys: [KEYS.drafts], words: 'drafts go caogao' },
    { label: t('Published'), keys: [KEYS.published], words: 'published go fabu' },
    { label: t('Tags'), keys: [KEYS.tags], words: 'tags go biaoqian' },
    { label: t('Settings'), keys: [KEYS.settings], words: 'settings go shezhi' },
  ] },
  { id: 'post', name: t('A post'), list: [
    { label: t('Next, previous'), keys: [KEYS.down, KEYS.up, 'J', 'K'], words: 'move down up shang xia' },
    { label: t('Open'), keys: [KEYS.open], words: 'open dakai' },
    { label: t('Open in new tab'), keys: [KEYS.tab], words: 'open tab dakai' },
    { label: t('Rename'), keys: [KEYS.name], words: 'rename title gaiming' },
    { label: t('New page under it'), keys: [KEYS.under], words: 'new note biji' },
    { label: t('Preview'), keys: [KEYS.preview], words: 'preview yulan' },
    { label: t('Publish'), keys: [KEYS.publish], words: 'publish fabu' },
    { label: t('Unpublish'), keys: [KEYS.unpublish], words: 'unpublish quxiao fabu' },
    { label: t('Properties'), keys: [KEYS.properties], words: 'properties panel shuxing' },
    { label: t('Version history'), keys: [KEYS.history], words: 'history version lishi banben' },
    { label: t('Copy link'), keys: [KEYS.copy], words: 'copy link url fuzhi lianjie' },
    { label: t('Open page'), keys: [KEYS.page], words: 'view page live wangye' },
    { label: t('Status'), keys: [KEYS.status], words: 'status stage ready idea zhuangtai jindu' },
    { label: t('Defer'), keys: [KEYS.defer], words: 'defer snooze later gezhi tuichi' },
    { label: t('Pin'), keys: [KEYS.pin], words: 'pin zhiding' },
    { label: t('Unlisted'), keys: [KEYS.unlisted], words: 'unlisted public gongkai' },
    { label: t('Move to'), keys: [KEYS.move], words: 'move space yidong' },
    { label: t('Export'), keys: [KEYS.export], words: 'export pdf word docx markdown daochu' },
    { label: t('Archive'), keys: [KEYS.archive], words: 'archive guidang' },
    { label: t('Delete'), keys: [KEYS.remove], words: 'delete remove shanchu' },
  ] },
  { id: 'text', name: t('Writing'), list: [
    { label: t('Insert'), keys: ['/'], words: 'insert slash menu charu' },
    { label: t('Bold'), keys: ['⌘B'], words: 'bold jiacu' },
    { label: t('Italic'), keys: ['⌘I'], words: 'italic xieti' },
    { label: t('Underline'), keys: ['⌘U'], words: 'underline xiahuaxian' },
    { label: t('Highlight'), keys: ['⌘⇧H'], words: 'highlight mark gaoliang' },
    { label: t('Strikethrough'), keys: ['⌘⇧X'], words: 'strike shanchuxian' },
    { label: t('Inline code'), keys: ['⌘E'], words: 'code daima' },
    { label: t('Link'), keys: ['⌘K'], words: 'link lianjie' },
    { label: t('Comment@margin'), keys: ['⌘⌥M'], words: 'comment pizhu' },
    { label: t('Heading'), keys: ['⌘⌥2', '⌘⌥3', '⌘⌥4'], words: 'heading biaoti' },
    { label: t('Bulleted list'), keys: ['⌘⇧8'], words: 'list bullet liebiao' },
    { label: t('Numbered list'), keys: ['⌘⇧9'], words: 'list number liebiao' },
    { label: t('Quote'), keys: ['⌘⇧B'], words: 'quote yinyong' },
    { label: t('Code block'), keys: ['⌘⇧\\'], words: 'code daima' },
    { label: t('Move block'), keys: ['⌥↑', '⌥↓'], words: 'move block yidong' },
    { label: t('Find and replace'), keys: [KEYS.find], words: 'find search replace chazhao tihuan sousuo' },
    { label: t('Undo'), keys: ['⌘Z'], words: 'undo chexiao' },
    { label: t('Redo'), keys: ['⌘⇧Z'], words: 'redo chongzuo' },
    { label: t('Leave the text'), keys: ['Esc'], words: 'leave blur likai' },
  ] },
];

// --- Whether a key is the one -----------------------------------------------------------

type Press = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>;
const NAMED: Record<string, string> = { '↑': 'ArrowUp', '↓': 'ArrowDown', '↵': 'Enter', '⌫': 'Backspace', Esc: 'Escape' };
/** With Shift or Alt these print something else, so it goes by where they are. */
const PLACED: Record<string, string> = { ',': 'Comma', '.': 'Period', '\\': 'Backslash', '/': 'Slash' };

/** Whether one step of a shortcut was pressed. */
export function pressed(step: string, event: Press): boolean {
  const [, signs = '', key = ''] = /^([⌘⌥⇧]*)(.+)$/u.exec(step) ?? [];
  if ((event.metaKey || event.ctrlKey) !== signs.includes('⌘') || event.altKey !== signs.includes('⌥')) return false;
  // It takes Shift on most keyboards, and prints wide with some.
  if (key === '?') return event.key === '?' || event.key === '？';
  if (event.shiftKey !== signs.includes('⇧')) return false;
  if (NAMED[key]) return event.key === NAMED[key];
  if (PLACED[key]) return event.key === key || event.code === PLACED[key];
  // A keyboard without Latin letters still has the key where the letter would be.
  return event.key.toUpperCase() === key || (!/^[a-z]$/iu.test(event.key) && event.code === `Key${key}`);
}

/** Those a menu answers to while it is open. Enter takes the row it is on. */
export const ofMenu = (items: MenuItem[], event: Press): MenuItem | undefined =>
  items.find((item) => item.keys && item.keys !== KEYS.open && !item.disabled && pressed(item.keys, event));

/** Keys that a text needs for itself, whatever is held with them. */
const ofText = (step: string) => /[↑↓↵⌫]|Esc/u.test(step) || !/[⌘⌥]/u.test(step);

const isField = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches('input:not([type="checkbox"], [type="radio"]), textarea, select'));
/** Something is open over the page, and the keys are its own. */
const isOver = () => document.querySelector('dialog[open], .hang') !== null;

// --- What the keys are about --------------------------------------------------------------

export interface Aim { items: () => MenuItem[]; label: string; element: HTMLElement | null }

/** The open page's own, and those of the row that is pointed at, which come first. */
let page: Aim | null = null;
let row: Aim | null = null;

/** What the keys do on this page when nothing in it is pointed at. */
export function usePageKeys(items: () => MenuItem[]): void {
  const latest = React.useRef(items);
  React.useLayoutEffect(() => { latest.current = items; });
  React.useEffect(() => {
    const mine: Aim = { items: () => latest.current(), label: '', element: null };
    page = mine;
    return () => { if (page === mine) page = null; };
  }, []);
}

/** The pointer has been still since a key moved the focus: what slides under it is not meant. */
let still = false;
let lastAt = '';
const rest = (on: boolean) => { still = on; document.documentElement.toggleAttribute('data-keyed', on); };

/** Hangs what can be done with a row on it, for the keys. */
export function rowKeys(items: () => MenuItem[], label: string) {
  const take = (event: { currentTarget: HTMLElement }) => { row = { items, label, element: event.currentTarget }; };
  const leave = (event: { currentTarget: HTMLElement }) => { if (row?.element === event.currentTarget) row = null; };
  return {
    'data-row': '',
    // A page scrolling by under the pointer sends these too, without any movement.
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const at = `${event.screenX}:${event.screenY}`;
      if (event.pointerType !== 'mouse' || (still && at === lastAt)) return;
      lastAt = at;
      if (still) {
        rest(false);
        // One row is meant at a time, and now it is the one under the pointer.
        if (document.activeElement instanceof HTMLElement && document.activeElement.closest('[data-row]')) document.activeElement.blur();
      }
      take(event);
    },
    onPointerLeave: leave,
    onFocus: take,
    onBlur: leave,
  };
}

/** To the next row, or the one before. False where there are none. */
function step(by: 1 | -1): boolean {
  const rows = [...document.querySelectorAll<HTMLElement>('.sheet [data-row]')];
  if (!rows.length) return false;
  const from = row?.element ? rows.indexOf(row.element) : -1;
  const next = rows[from < 0 ? (by > 0 ? 0 : rows.length - 1) : Math.min(rows.length - 1, Math.max(0, from + by))]!;
  rest(true);
  next.querySelector<HTMLElement>('a[href]')?.focus({ preventScroll: true });
  next.scrollIntoView({ block: 'nearest' });
  return true;
}

// --- Listening -------------------------------------------------------------------------------

export interface Does { keys: string; run: () => void; /** Also over something that is open. */ always?: boolean }

const AFTER_FIRST_MS = 1600;
let first: string | null = null;
let timer = 0;
const listeners = new Set<() => void>();
const setFirst = (key: string | null) => {
  window.clearTimeout(timer);
  first = key;
  if (key) timer = window.setTimeout(() => setFirst(null), AFTER_FIRST_MS);
  for (const listener of listeners) listener();
};
/** The first key of two, while the second is awaited. */
export const useFirst = () => React.useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => first);

/** Which of ⌘ ⇧ ⌥ are down now, for the caps that light up with them. */
const hold = (event: KeyboardEvent | PointerEvent | null) => {
  const held = event ? [(event.metaKey || event.ctrlKey) && 'mod', event.shiftKey && 'shift', event.altKey && 'alt'].filter(Boolean).join(' ') : '';
  if (held) document.documentElement.dataset.held = held; else delete document.documentElement.dataset.held;
};

/** `onMenu`: opens what a row leads on to, beside that row. */
export function useShortcuts(does: Does[], onMenu: (aim: Aim, items: MenuItem[]) => void): void {
  const latest = React.useRef({ does, onMenu });
  React.useLayoutEffect(() => { latest.current = { does, onMenu }; });
  React.useEffect(() => {
    // As it was before the key did anything: by the time it gets here a menu may be gone.
    let over = false;
    const before = (event: KeyboardEvent) => { over = isOver(); hold(event); };

    const press = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || /^(?:Shift|Meta|Control|Alt)$/u.test(event.key)) return;
      const all = latest.current.does;
      const typing = isField(event.target);
      const done = (run: () => void) => { event.preventDefault(); setFirst(null); run(); };

      if (first) {
        const second = typing || over ? undefined : all.find(({ keys }) => keys.startsWith(`${first} `) && pressed(keys.split(' ')[1]!, event));
        if (second) { done(second.run); return; }
        setFirst(null);
      }
      if (typing && event.key === 'Escape' && !over) {
        // Out of the text, where the single keys work.
        if ((event.target as HTMLElement).closest('.column')) done(() => (event.target as HTMLElement).blur());
        return;
      }
      const own = all.find(({ keys, always }) => !keys.includes(' ') && (!over || always) && !(typing && ofText(keys)) && pressed(keys, event));
      const held = event.metaKey || event.ctrlKey || event.altKey;
      // It is saved already; the browser would save the page itself, as a file.
      if (!own && pressed('⌘S', event)) event.preventDefault();
      if (over) { if (own) done(own.run); return; }

      const lead = event.key.toUpperCase();
      if (!typing && !held && !event.shiftKey && all.some(({ keys }) => keys.startsWith(`${lead} `))) { done(() => setFirst(lead)); return; }

      if (!typing && !held && !event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp' || lead === 'J' || lead === 'K')) {
        if (step(event.key === 'ArrowDown' || lead === 'J' ? 1 : -1)) event.preventDefault();
        return;
      }
      // A link or a button that has the focus takes Enter for itself.
      const taken = event.key === 'Enter' && event.target instanceof Element && event.target.closest('a, button') !== null;
      for (const aim of [row, page]) {
        // What is written belongs to the page and not to a row the pointer was left on.
        if (!aim || taken || (typing && aim === row)) continue;
        // A list can change its order under a pointer that rests.
        if (aim.element && !(aim.element.isConnected && (aim.element.contains(document.activeElement) || (!still && aim.element.matches(':hover'))))) { row = null; continue; }
        const item = aim.items().find(({ keys, disabled }) => keys && !disabled && !(typing && ofText(keys)) && pressed(keys, event));
        if (!item) continue;
        done(() => (item.more ? latest.current.onMenu(aim, item.more) : item.run?.()));
        return;
      }
      if (own) done(own.run);
    };
    const up = (event: KeyboardEvent) => hold(event);
    const away = () => { hold(null); setFirst(null); };
    // Another program can take a key while it is down, and its going up is never heard of.
    const check = (event: PointerEvent) => { if (document.documentElement.dataset.held) hold(event); };
    document.addEventListener('pointermove', check);
    document.addEventListener('keydown', before, true);
    document.addEventListener('keydown', press);
    document.addEventListener('keyup', up, true);
    window.addEventListener('blur', away);
    return () => {
      document.removeEventListener('pointermove', check);
      document.removeEventListener('keydown', before, true);
      document.removeEventListener('keydown', press);
      document.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', away);
    };
  }, []);
}
