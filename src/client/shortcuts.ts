// What can be done from the keyboard. Every shortcut is written down once, here:
// the menus, the tooltips and the guide all read it from this list.
//
// A single letter works on what the pointer or the focus is on, and only while
// nothing is being typed. `G D` is one key and then the other.

import * as React from 'react';

import { holders, isOfText, KEY_NAMES, keysClash, keysFor, keyTrouble, USUAL, type KeyName, type OwnKeys, type TextKeyName } from '#core/shared/keys.ts';
import { t } from '#core/shared/words.ts';
import { keys, pressed } from '#ui/keys.ts';
import { say } from '#ui/Notes.tsx';
import { chooseAll, chooseNone, chooseOne, chooseTo, chosenIds, isChosen, rowBeside } from './chosen.ts';
import { prefer, prefs } from './prefs.ts';
import type { MenuItem } from './ui/ui.tsx';

/** What goes by the same keys for everybody. */
const FIXED = { back: 'Esc', down: '↓', up: '↑', open: '↵', tab: '⌘↵', write: '↵' } as const;
type Name = KeyName | keyof typeof FIXED;
/** As they are now for whoever is here: each is looked up when it is read. */
export const KEYS = Object.defineProperties({ ...FIXED }, Object.fromEntries(KEY_NAMES.map((name) => [name, { enumerable: true, get: () => keysFor(name, prefs().keys) }]))) as unknown as Readonly<Record<Name, string>>;

/** `more`: keys that are always there beside them. */
export interface Told { label: string; of: Name[]; more?: string[]; words?: string }
export interface Part { id: 'app' | 'go' | 'post' | 'text'; name: string; list: Told[] }
export const keysOf = ({ of, more = [] }: Told): string[] => [...of.map((name) => KEYS[name]), ...more].filter(Boolean);

/** All of them, as the guide shows them. */
export const PARTS: Part[] = [
  { id: 'app', name: t('Everywhere'), list: [
    { label: t('Search posts and actions'), of: ['commands', 'search'], words: 'search command sousuo mingling' },
    { label: t('Shortcuts'), of: ['guide'], words: 'shortcut keyboard kuaijiejian' },
    { label: t('Writing help'), of: ['help'], words: 'help syntax markdown yufa bangzhu' },
    { label: t('New post or note'), of: ['create'], words: 'new create xin' },
    { label: t('Sidebar'), of: ['side'], words: 'sidebar cebianlan' },
    { label: t('Back'), of: ['back'], words: 'back leave fanhui' },
  ] },
  { id: 'go', name: t('Go to'), list: [
    { label: t('All posts'), of: ['all'], words: 'all go quanbu' },
    { label: t('All spaces'), of: ['spaces'], words: 'home spaces overview shouye kongjian zonglan' },
    { label: t('For you'), of: ['waiting'], words: 'waiting go' },
    { label: t('Drafts'), of: ['drafts'], words: 'drafts go caogao' },
    { label: t('Published'), of: ['published'], words: 'published go fabu' },
    { label: t('Tags'), of: ['tags'], words: 'tags go biaoqian' },
    { label: t('Settings'), of: ['settings'], words: 'settings go shezhi' },
  ] },
  { id: 'post', name: t('A post'), list: [
    { label: t('Next, previous'), of: ['down', 'up'], more: ['J', 'K'], words: 'move down up shang xia' },
    { label: t('Open'), of: ['open'], words: 'open dakai' },
    { label: t('Open in new tab'), of: ['tab'], words: 'open tab dakai' },
    { label: t('Select'), of: ['choose'], words: 'select several choose multiple xuanze duoxuan' },
    { label: t('Select up to there'), of: [], more: ['⇧↑', '⇧↓'], words: 'select range several xuanze duoxuan' },
    { label: t('Select all'), of: [], more: ['⌘A'], words: 'select all quanxuan' },
    { label: t('Rename'), of: ['name'], words: 'rename title gaiming' },
    { label: t('New page under it'), of: ['under'], words: 'new note biji' },
    { label: t('Preview'), of: ['preview'], words: 'preview yulan' },
    { label: t('Publish'), of: ['publish'], words: 'publish fabu' },
    { label: t('Unpublish'), of: ['unpublish'], words: 'unpublish quxiao fabu' },
    { label: t('Properties'), of: ['properties'], words: 'properties panel shuxing' },
    { label: t('Version history'), of: ['history'], words: 'history version lishi banben' },
    { label: t('Copy link'), of: ['copy'], words: 'copy link url fuzhi lianjie' },
    { label: t('Open page'), of: ['page'], words: 'view page live wangye' },
    { label: t('Status'), of: ['status'], words: 'status stage ready idea zhuangtai jindu' },
    { label: t('Defer'), of: ['defer'], words: 'defer snooze later gezhi tuichi' },
    { label: t('Pin'), of: ['pin'], words: 'pin zhiding' },
    { label: t('Unlisted'), of: ['unlisted'], words: 'unlisted public gongkai' },
    { label: t('Move to'), of: ['move'], words: 'move space yidong' },
    { label: t('Export'), of: ['export'], words: 'export pdf word docx markdown daochu' },
    { label: t('Archive'), of: ['archive'], words: 'archive guidang' },
    { label: t('Delete'), of: ['remove'], words: 'delete remove shanchu' },
  ] },
  { id: 'text', name: t('Writing'), list: [
    { label: t('Insert'), of: [], more: ['/'], words: 'insert slash menu charu' },
    { label: t('Bold'), of: ['bold'], words: 'bold jiacu' },
    { label: t('Italic'), of: ['italic'], words: 'italic xieti' },
    { label: t('Underline'), of: ['underline'], words: 'underline xiahuaxian' },
    { label: t('Highlight'), of: ['highlight'], words: 'highlight mark gaoliang' },
    { label: t('Strikethrough'), of: ['strike'], words: 'strike shanchuxian' },
    { label: t('Inline code'), of: ['inline'], words: 'code daima' },
    { label: t('Link selected text'), of: ['link'], words: 'link lianjie' },
    { label: t('Comment@margin'), of: ['comment'], words: 'comment pizhu' },
    { label: t('Heading'), of: ['heading1', 'heading2', 'heading3'], words: 'heading biaoti' },
    { label: t('Bulleted list'), of: ['bullets'], words: 'list bullet liebiao' },
    { label: t('Numbered list'), of: ['numbers'], words: 'list number liebiao' },
    { label: t('Quote'), of: ['quote'], words: 'quote yinyong' },
    { label: t('Code block'), of: ['block'], words: 'code daima' },
    { label: t('Move block'), of: ['raise', 'lower'], words: 'move block yidong' },
    { label: t('Add alternative'), of: ['alternative'], words: 'alternative wording version beixuan xiefa' },
    { label: t('Markdown source'), of: ['source'], words: 'markdown source code raw typora yuanma daima 源码 源代码' },
    { label: t('Find and replace'), of: ['find'], words: 'find search replace chazhao tihuan sousuo' },
    { label: t('Undo'), of: [], more: ['⌘Z'], words: 'undo chexiao' },
    { label: t('Redo'), of: [], more: ['⌘⇧Z'], words: 'redo chongzuo' },
    { label: t('Leave the text'), of: ['back'], words: 'leave blur likai' },
  ] },
];

// --- Taking others -----------------------------------------------------------------

export const isOwn = (name: Name): name is KeyName => !(name in FIXED);
export const labelOf = (name: KeyName): string => PARTS.flatMap(({ list }) => list).find(({ of }) => of.includes(name))!.label;
/** The ones that are not as usual. */
export const changedKeys = (): KeyName[] => KEY_NAMES.filter((name) => KEYS[name] !== USUAL[name]);
const written = (set: Partial<Record<KeyName, string>>): OwnKeys => Object.fromEntries(Object.entries(set).map(([name, keys]) => [name, keys === USUAL[name as KeyName] ? null : keys]));
/** Back to the usual ones, unless somebody else has them by now. */
export function usualKeys(names: KeyName[] = changedKeys()): void {
  const usual = { ...prefs().keys, ...Object.fromEntries(names.map((name) => [name, null])) };
  const taken = keysClash(usual)?.find((name) => names.includes(name)) ?? names.find((name) => !keysFor(name, usual));
  if (taken) takeKeys(taken, USUAL[taken]); else prefer({ keys: usual });
}

/** Gives it other keys. When somebody else has them already it is said who, and the two can change places. */
export function takeKeys(name: KeyName, wanted: string): void {
  const own = prefs().keys;
  if (KEYS[name] === wanted) return;
  const trouble = keyTrouble(name, wanted);
  if (trouble) { say(trouble === 'bare' ? t('Add {a} or {b}', { a: keys('⌘').trim(), b: keys('⌥').trim() }) : t('{keys} cannot be used', { keys: keys(wanted) }), { bad: true }); return; }
  const others = holders(name, wanted, own);
  if (!others.length) { prefer({ keys: { ...own, ...written({ [name]: wanted }) } }); return; }
  const swapped = { ...own, ...written({ [name]: wanted, ...Object.fromEntries(others.map((other) => [other, KEYS[name]])) }) };
  const both = others.every((other) => KEYS[other] === wanted && !keyTrouble(other, KEYS[name])) && !keysClash(swapped);
  say(t('{keys} is for “{name}”', { keys: keys(KEYS[others[0]!]), name: labelOf(others[0]!) }), { bad: true, action: both ? { label: t('Swap'), run: () => prefer({ keys: swapped }) } : undefined });
}

// --- In a text -----------------------------------------------------------------------

/** Presses a text would have taken, and which are meant for the page. */
const handed = new WeakSet<Event>();
/**
 * What a press in a text means where keys were chosen anew. A text knows the
 * usual ones by itself, so there is nothing to say as long as nothing changed.
 * `page`: the text is not to have it, even if it would know what to do with it.
 */
export function meantInText(event: KeyboardEvent): TextKeyName | 'page' | null {
  const changed = changedKeys();
  if (!changed.length) return null;
  const mine = changed.filter((name) => pressed(KEYS[name], event));
  const own = mine.find(isOfText);
  if (own) return own;
  return mine.some((name) => !ofText(KEYS[name])) || changed.some((name) => isOfText(name) && pressed(USUAL[name], event)) ? 'page' : null;
}
export function handOn(event: KeyboardEvent): void {
  // What the browser would do with it by itself, such as bold letters of its own. An arrow still moves.
  if (event.key.startsWith('Arrow')) return;
  event.preventDefault();
  handed.add(event);
}

/** Keys that a text needs for itself, whatever is held with them. */
const ofText = (step: string) => /[↑↓↵⌫]|Esc/u.test(step) || !/[⌘⌥]/u.test(step);

const isField = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches('input:not([type="checkbox"], [type="radio"]), textarea, select'));
/** Something is open over the page, and the keys are its own. */
export const isOver = () => document.querySelector('dialog[open], .hang') !== null;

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

/** What the keys do with all that were chosen, wherever the pointer is. */
let several: (() => MenuItem[]) | null = null;
export function useChosenKeys(items: () => MenuItem[]): void {
  const latest = React.useRef(items);
  React.useLayoutEffect(() => { latest.current = items; });
  React.useEffect(() => {
    const mine = () => latest.current();
    several = mine;
    return () => { if (several === mine) several = null; };
  }, []);
}
/** What is not done with one of them alone. */
const FOR_ALL = PARTS.find(({ id }) => id === 'post')!.list.flatMap(({ of }) => of).filter((name) => !['choose', 'open', 'tab', 'down', 'up'].includes(name));

/** One of the things to be done with the open page, for whoever asks for it by name. */
export const onPage = (id: string): MenuItem | undefined => page?.items().find((item) => item.id === id);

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
  goTo(rows[from < 0 ? (by > 0 ? 0 : rows.length - 1) : Math.min(rows.length - 1, Math.max(0, from + by))]!);
  return true;
}

function goTo(next: HTMLElement): void {
  rest(true);
  next.querySelector<HTMLElement>('a[href]')?.focus({ preventScroll: true });
  next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** One row further, with all that were chosen so far. */
function reach(by: 1 | -1): boolean {
  const at = row?.element;
  if (!at?.dataset.post) return false;
  const next = rowBeside(at, by);
  if (!chosenIds().length) chooseOne(at);
  if (next) { goTo(next); chooseTo(next); }
  return true;
}

/** Where rows stand beside one another, to the one across: in the nearest column on that side, at about the same height. */
function across(by: 1 | -1): boolean {
  const here = row?.element?.closest('.rooms') ? row.element.getBoundingClientRect() : null;
  if (!here) return document.querySelector('.rooms') !== null && step(1);
  const beside = [...document.querySelectorAll<HTMLElement>('.rooms [data-row]')].map((element) => ({ element, box: element.getBoundingClientRect() }))
    .filter(({ box }) => (by > 0 ? box.left >= here.right - 1 : box.right <= here.left + 1));
  const near = Math.min(...beside.map(({ box }) => Math.abs(box.left - here.left)));
  const [next] = beside.filter(({ box }) => Math.abs(box.left - here.left) < near + 40).sort((a, b) => Math.abs(a.box.top - here.top) - Math.abs(b.box.top - here.top));
  if (next) goTo(next.element);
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
      if ((event.defaultPrevented && !handed.has(event)) || event.isComposing || event.keyCode === 229 || /^(?:Shift|Meta|Control|Alt)$/u.test(event.key)) return;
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
      if (!typing && !over && event.key === 'Escape' && chosenIds().length) { done(() => chooseNone()); return; }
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
      if (!typing && !held && event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp') && reach(event.key === 'ArrowDown' ? 1 : -1)) { event.preventDefault(); return; }
      if (!typing && pressed('⌘A', event) && chooseAll()) { event.preventDefault(); return; }
      // A link or a button that has the focus takes Enter for itself.
      const taken = event.key === 'Enter' && event.target instanceof Element && event.target.closest('a, button') !== null;
      if (several && !typing && !taken) {
        const item = several().find(({ keys }) => keys && pressed(keys, event));
        if (item?.disabled) { event.preventDefault(); if (item.hint) say(item.hint, { bad: true }); return; }
        if (item) {
          const element = row?.element?.dataset.post && isChosen(row.element.dataset.post) ? row.element : document.querySelector<HTMLElement>('.chosen-bar');
          done(() => (item.more ? latest.current.onMenu({ items: several!, label: item.label, element }, item.more) : item.run?.()));
          return;
        }
        if (FOR_ALL.some((name) => pressed(KEYS[name], event))) { event.preventDefault(); return; }
      }
      if (!typing && !held && !event.shiftKey && (event.key === 'ArrowRight' || event.key === 'ArrowLeft') && across(event.key === 'ArrowRight' ? 1 : -1)) {
        event.preventDefault();
        return;
      }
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
