// The few parts everything else is made of.

import { autoUpdate, computePosition, flip, offset, shift, size, type Placement } from '@floating-ui/dom';
import * as React from 'react';
import { createPortal } from 'react-dom';

import { keysOn } from '#core/shared/keys.ts';
import { locale, t } from '#core/shared/words.ts';
import { Icon, type IconName } from '../icons.tsx';
import { ofMenu } from '../shortcuts.ts';
import { isNarrow, swallowTap, usePulled } from './sheet.ts';

/** A callback whose identity never changes and whose body is always the latest. */
export function useLatest<Args extends unknown[], Result>(fn: (...args: Args) => Result): (...args: Args) => Result {
  const latest = React.useRef(fn);
  React.useLayoutEffect(() => { latest.current = fn; });
  return React.useCallback((...args: Args) => latest.current(...args), []);
}

export const isMac = /Mac|iPhone|iPad/u.test(navigator.platform);
export const keys = (text: string) => keysOn(isMac, text);
/** The input method is still using this key. */
export const composing = (event: React.KeyboardEvent) => event.nativeEvent.isComposing || event.keyCode === 229;

export function useMedia(query: string): boolean {
  return React.useSyncExternalStore(
    (listener) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', listener);
      return () => list.removeEventListener('change', listener);
    },
    () => window.matchMedia(query).matches,
  );
}
/** Says on a list that there is more of it above or below, so that it is seen to scroll. */
export function useMore(list: React.RefObject<HTMLElement | null>, shown = true): void {
  React.useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const look = () => {
      element.toggleAttribute('data-above', element.scrollTop > 2);
      element.toggleAttribute('data-below', element.scrollTop + element.clientHeight < element.scrollHeight - 2);
    };
    look();
    const size = new ResizeObserver(look);
    size.observe(element);
    const rows = new MutationObserver(look);
    rows.observe(element, { childList: true });
    element.addEventListener('scroll', look, { passive: true });
    return () => { size.disconnect(); rows.disconnect(); element.removeEventListener('scroll', look); };
  }, [list, shown]);
}
export { NARROW } from './sheet.ts';

// --- What an icon does, said beside it -------------------------------------------------

const TIP_AFTER_MS = 500;
/** Just after one was read, the next one along needs no waiting. */
const TIP_WARM_MS = 400;
let warmUntil = 0;

/** All as high and as wide as each other, in a box of 24: they stand in one line and are seen as one set. */
const SIGNS: Record<string, string> = {
  '⌘': 'M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3',
  '⇧': 'M8 20.500v-8H3.500L12 3.500l8.500 9H16v8Z',
  '⌥': 'M3 5h5.500l7 14H21M14 5h7',
  '↑': 'M12 20.500v-17M4.500 11 12 3.500l7.500 7.500',
  '↓': 'M12 3.500v17M4.500 13l7.500 7.500 7.500-7.500',
  '↵': 'M20.500 4v7a3 3 0 0 1-3 3H3.500M9 8.500 3.500 14 9 19.500',
  '⌫': 'M9 4.500h12v15H9L2.500 12ZM17.500 9l-6 6M11.500 9l6 6',
};
const HELD: Record<string, string> = { '⌘': 'mod', Ctrl: 'mod', '⇧': 'shift', Shift: 'shift', '⌥': 'alt', Alt: 'alt' };
/** The keys of a shortcut, each on its own cap. Signs are drawn, as high as the letters beside them. One that is held down lights up. */
export const Keys = ({ of }: { of: string }) => (
  <span className="caps">
    {of.split(' ').map((step, at) => (
      <React.Fragment key={at}>
        {at > 0 && <span className="caps-then">{t('then')}</span>}
        {keys(step).match(/Ctrl|Shift|Alt|Esc|\S/gu)?.map((key, index) => (
          <kbd key={index} data-hold={HELD[key]} data-word={key.length > 1 && !SIGNS[key] ? '' : undefined}>{SIGNS[key] ? <><svg viewBox="0 0 24 24" aria-hidden="true"><path d={SIGNS[key]} /></svg><span className="unseen">{key}</span></> : key}</kbd>
        ))}
      </React.Fragment>
    ))}
  </span>
);
/** Whether it is a shortcut and not signs to be typed. */
export const isKeys = (text: string) => /[⌘⌥⇧]/u.test(text);

/** An open dialog lies above the whole page, so what opens from inside it has to live in it. */
const homeOf = (anchor: HTMLElement | Spot | null): HTMLElement => (anchor instanceof HTMLElement ? anchor.closest('dialog') : null) ?? document.body;

/** Hangs the words on an element for as long as the pointer rests there. */
export function useTip(label: string | undefined, shortcut?: string) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const timer = React.useRef(0);
  const hide = () => {
    window.clearTimeout(timer.current);
    if (anchor) warmUntil = Date.now() + TIP_WARM_MS;
    setAnchor(null);
  };
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  const props = label ? {
    onPointerEnter: (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'mouse') return;
      const element = event.currentTarget;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setAnchor(element), Date.now() < warmUntil ? 0 : TIP_AFTER_MS);
    },
    onPointerLeave: hide,
    onPointerDown: hide,
  } : {};
  return { props, tip: anchor && label ? <Tip anchor={anchor} label={label} shortcut={shortcut} /> : null };
}

function Tip({ anchor, label, shortcut }: { anchor: HTMLElement; label: string; shortcut?: string }) {
  const tip = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const element = tip.current!;
    // Above what opened under it, when something did.
    const isOpen = anchor.getAttribute('aria-expanded') === 'true';
    void computePosition(anchor, element, { placement: isOpen ? 'top' : 'bottom', strategy: 'fixed', middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })] })
      .then(({ x, y }) => { element.style.translate = `${Math.round(x)}px ${Math.round(y)}px`; element.dataset.placed = ''; });
  }, [anchor]);
  return createPortal(<div ref={tip} className="tip" role="tooltip">{label}{shortcut && <Keys of={shortcut} />}</div>, homeOf(anchor));
}

export function Button({ icon, label, shortcut, kind = 'quiet', children, className = '', onPointerEnter, onPointerLeave, onPointerDown, ...rest }: {
  icon?: IconName;
  /** For a button that is only an icon: what it does, read out and on hover. */
  label?: string;
  /** Said beside the label: `⌘B`. */
  shortcut?: string;
  kind?: 'quiet' | 'plain' | 'main' | 'danger';
} & React.ButtonHTMLAttributes<HTMLButtonElement> & { ref?: React.Ref<HTMLButtonElement> }) {
  const { props, tip } = useTip(children ? undefined : label, shortcut);
  return (
    <>
      <button
        type="button"
        className={`button button-${kind} ${children ? '' : 'button-icon'} ${className}`}
        aria-label={label}
        onPointerEnter={(event) => { props.onPointerEnter?.(event); onPointerEnter?.(event); }}
        onPointerLeave={(event) => { props.onPointerLeave?.(); onPointerLeave?.(event); }}
        onPointerDown={(event) => { props.onPointerDown?.(); onPointerDown?.(event); }}
        {...rest}
      >
        {icon && <Icon name={icon} />}
        {children}
      </button>
      {tip}
    </>
  );
}

/** `id`: for words beside it that turn it too. */
export function Switch({ id, on, onChange, label }: { id?: string; on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button id={id} type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}><span /></button>
  );
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What stood there fades away after it is gone, so that nothing waits for it. */
export function fadeOut(element: HTMLElement): void {
  if (still() || !element.isConnected) return;
  const shade = element.cloneNode(true) as HTMLElement;
  const scrolled = element.querySelectorAll('*');
  shade.classList.add('leaving');
  shade.inert = true;
  for (const attribute of ['id', 'role', 'aria-label']) shade.removeAttribute(attribute);
  shade.querySelectorAll('[id]').forEach((inside) => inside.removeAttribute('id'));
  document.body.append(shade);
  shade.scrollTop = element.scrollTop;
  shade.querySelectorAll('*').forEach((inside, index) => { inside.scrollTop = scrolled[index]!.scrollTop; });
  if (shade.matches('.shade')) {
    void shade.animate({ opacity: 0 }, { duration: 200, fill: 'forwards' }).finished.finally(() => shade.remove());
    return;
  }
  // What came up from below goes back there.
  const sinks = isNarrow() && shade.matches('.hang:not(.menu-beside), .under');
  if (sinks && shade.matches('.under')) {
    shade.firstElementChild!.animate({ translate: '0 110%' }, { duration: 200, easing: 'cubic-bezier(0.4, 0, 0.8, 0.6)', fill: 'forwards' });
    void shade.animate({ backgroundColor: 'transparent' }, { duration: 200, fill: 'forwards' }).finished.finally(() => shade.remove());
    return;
  }
  void shade.animate(sinks ? { translate: '0 110%' } : { opacity: 0, scale: 0.98 }, { duration: sinks ? 200 : 90, easing: sinks ? 'cubic-bezier(0.4, 0, 0.8, 0.6)' : 'ease-out', fill: 'forwards' }).finished.finally(() => shade.remove());
}

/** Something that opens downwards in its place and closes the same way, with what was last in it. */
export function Unfold({ open, className, children }: { open: boolean; className?: string; children: React.ReactNode }) {
  const box = React.useRef<HTMLDivElement>(null);
  const [here, setHere] = React.useState(open);
  const was = React.useRef(open);
  const last = React.useRef(children);
  if (open) last.current = children;
  if (open && !here) setHere(true);
  React.useLayoutEffect(() => {
    const element = box.current;
    if (was.current === open || !element) return;
    was.current = open;
    if (still()) { if (!open) setHere(false); return; }
    // From wherever it was when it is turned around half way.
    const running = element.getAnimations().length > 0;
    const from = running ? element.offsetHeight : open ? 0 : element.scrollHeight;
    const faint = running ? getComputedStyle(element).opacity : open ? '0' : '1';
    element.getAnimations().forEach((animation) => animation.cancel());
    const to = open ? element.scrollHeight : 0;
    const moving = element.animate(
      [{ height: `${from}px`, opacity: faint, overflow: 'clip' }, { height: `${to}px`, opacity: open ? 1 : 0, overflow: 'clip' }],
      { duration: open ? 200 : 150, easing: 'cubic-bezier(0.25, 0.8, 0.35, 1)', fill: open ? 'none' : 'forwards' },
    );
    if (!open) moving.onfinish = () => setHere(false);
  }, [open]);
  return here ? <div ref={box} className={className} inert={!open}>{last.current}</div> : null;
}

/** A place on the screen, for what opens where the pointer was. */
export interface Spot { x: number; y: number }

/** Whether Tab would lead out of this panel. */
const edgeOf = (panel: HTMLElement, back: boolean) => {
  const at = document.activeElement;
  const all = [...panel.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]')]
    .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0);
  return back ? at === panel || at === all[0] : !all.length || at === all.at(-1);
};

/** What each panel hangs on. */
const hungOn = new WeakMap<Element, HTMLElement>();

/**
 * What Safari on a phone takes the colour of its bars from: what is fixed at the top and at the bottom, but for
 * what is seen through, as anything that darkens the page. So these carry the darkened colour, and draw nothing.
 */
export const Tint = () => <><i className="tint" aria-hidden="true" /><i className="tint tint-low" aria-hidden="true" /></>;

/** On a phone, what darkens the page under a sheet. */
function Shade() {
  const shade = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => { const element = shade.current!; return () => { if (isNarrow()) fadeOut(element); }; }, []);
  return <div ref={shade} className="shade"><Tint /></div>;
}

/** A panel hung on something. Closes on a click elsewhere, on Escape and when focus leaves. */
export function Hang({ anchor, onClose, placement = 'bottom-start', gap = 6, className = '', children, label }: {
  anchor: HTMLElement | Spot | null;
  onClose: () => void;
  placement?: Placement;
  gap?: number;
  className?: string;
  children: React.ReactNode;
  label: string;
}) {
  const panel = React.useRef<HTMLDivElement>(null);
  const close = useLatest(onClose);
  usePulled(panel, close);
  React.useLayoutEffect(() => {
    const element = panel.current!;
    return () => fadeOut(element);
  }, []);
  React.useLayoutEffect(() => {
    const element = panel.current;
    if (!element || !anchor) return;
    const at = anchor instanceof HTMLElement ? anchor : { getBoundingClientRect: () => new DOMRect(anchor.x, anchor.y, 0, 0) };
    return autoUpdate(at, element, () => {
      void computePosition(at, element, {
        placement,
        strategy: 'fixed',
        middleware: [offset(gap), flip({ padding: 12 }), shift({ padding: 8 }), size({
          padding: 12,
          apply: ({ availableHeight }) => element.style.setProperty('--room', `${Math.floor(availableHeight)}px`),
        })],
      }).then(({ x, y, placement: side }) => {
        element.style.left = `${Math.round(x)}px`;
        element.style.top = `${Math.round(y)}px`;
        element.dataset.side = side;
        element.dataset.placed = '';
      });
    });
  }, [anchor, placement, gap]);
  // What was pressed to open it may be gone, as a row of a menu is. Escape has to be heard all the same.
  // Whoever opened it with a key goes on with Tab in here, though it stands at the end of the page.
  React.useEffect(() => {
    const at = document.activeElement;
    if (at === document.body || (at === anchor && at?.matches(':focus-visible'))) panel.current?.focus({ preventScroll: true });
  }, []);
  // And comes back to where they were, unless what they chose has taken them elsewhere. A hand on the mouse wants no ring there.
  React.useLayoutEffect(() => {
    if (!(anchor instanceof HTMLElement) || !anchor.matches(':focus-visible')) return;
    const element = panel.current!;
    return () => { if (element.contains(document.activeElement)) anchor.focus({ preventScroll: true }); };
  }, [anchor]);
  React.useLayoutEffect(() => { if (anchor instanceof HTMLElement) hungOn.set(panel.current!, anchor); }, [anchor]);
  React.useEffect(() => {
    const outside = (event: PointerEvent) => {
      // A menu that hangs on something in here is a part of it.
      for (let at: Element | null | undefined = event.target as Element; at; at = hungOn.get(at.closest('.hang')!)) {
        if (panel.current?.contains(at) || (anchor instanceof HTMLElement && anchor.contains(at))) return;
      }
      if (isNarrow() && event.pointerType !== 'mouse') swallowTap();
      close();
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [anchor, close]);
  return createPortal(<>
    <Shade />
    <div
      ref={panel}
      className={`hang ${className}`}
      tabIndex={-1}
      role="dialog"
      aria-label={label}
      onKeyDown={(event) => {
        if (composing(event)) return;
        if (event.key === 'Tab' && anchor instanceof HTMLElement && edgeOf(panel.current!, event.shiftKey)) {
          // The way out leads on from what it hangs on. Forward is the browser's own step from there.
          event.stopPropagation();
          if (event.shiftKey) event.preventDefault();
          anchor.focus();
          close();
        }
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        close();
        if (anchor instanceof HTMLElement) anchor.focus();
      }}
    >
      {children}
    </div></>,
    homeOf(anchor),
  );
}

/** A button and what it opens. */
export function Pop({ button, children, label, placement, className, open: held, onOpen }: {
  button: (props: { ref: React.RefCallback<HTMLElement>; onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': 'dialog' }) => React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  label: string;
  placement?: Placement;
  className?: string;
  open?: boolean;
  onOpen?: (open: boolean) => void;
}) {
  const [own, setOwn] = React.useState(false);
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const open = held ?? own;
  const set = (next: boolean) => { setOwn(next); onOpen?.(next); };
  return (
    <>
      {button({ ref: setAnchor, onClick: () => set(!open), 'aria-expanded': open, 'aria-haspopup': 'dialog' })}
      {open && anchor && <Hang anchor={anchor} label={label} placement={placement} className={className} onClose={() => set(false)}>{children(() => set(false))}</Hang>}
    </>
  );
}

export interface MenuItem {
  id: string;
  label: string;
  icon?: IconName | React.ReactElement;
  hint?: string;
  /** The shortcut for it, which works while the menu is open too. */
  keys?: string;
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
  /** A thin gap above. */
  apart?: boolean;
  /** Opens these beside it instead of doing something. */
  more?: MenuItem[];
  /** More than one of those can be checked. */
  many?: boolean;
  /** One of the few that are used most: on a phone a button over the rest. */
  tile?: boolean;
  run?: () => void;
}

/** The menu beside a row of a menu. */
function Beside({ row, name, items, many, onDone, onBack }: { row: HTMLElement; name: string; items: MenuItem[]; many?: boolean; onDone: () => void; onBack: () => void }) {
  const panel = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const element = panel.current!;
    void computePosition(row, element, { placement: 'right-start', strategy: 'fixed', middleware: [offset({ mainAxis: 4, crossAxis: -4 }), flip({ padding: 8 }), shift({ padding: 8, crossAxis: true })] })
      .then(({ x, y }) => { element.style.left = `${Math.round(x)}px`; element.style.top = `${Math.round(y)}px`; element.dataset.placed = ''; });
  }, [row]);
  return (
    <div
      ref={panel}
      className="hang menu-beside"
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') { row.focus(); onBack(); }
        // The rest of the keys are this menu's own; Escape closes it all.
        if (event.key !== 'Escape') event.stopPropagation();
      }}
    >
      {/* On a phone it covers the menu it came from. */}
      <button type="button" className="row menu-back" onClick={onBack}><Icon name="left" /><span className="row-label">{name}</span></button>
      <Menu items={items} many={many} onDone={onDone} />
    </div>
  );
}

/** `many`: more than one of them can be checked. */
export function Menu({ items, onDone, many }: { items: MenuItem[]; onDone: () => void; many?: boolean }) {
  const root = React.useRef<HTMLDivElement>(null);
  const [beside, setBeside] = React.useState<{ id: string; row: HTMLElement } | null>(null);
  useMore(root);
  // On a phone the menu itself: a row lit before anything was touched looks chosen.
  React.useEffect(() => { (isNarrow() ? root.current : root.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? root.current?.querySelector<HTMLElement>('[role^="menuitem"]'))?.focus({ preventScroll: true }); }, []);
  const open = beside && items.find((item) => item.id === beside.id);
  // On a phone what is used most is a row of buttons, and the rest lies in parts that belong together.
  const tiles = isNarrow() ? items.filter(({ tile }) => tile) : [];
  const parts = !isNarrow() ? null : items.filter(({ tile }) => !tile).reduce<MenuItem[][]>((all, item) => { if (item.apart || !all.length) all.push([item]); else all.at(-1)!.push(item); return all; }, []);
  const row = (item: MenuItem) => (
    <button
      key={item.id}
      data-id={item.id}
      type="button"
      role={item.checked === undefined ? 'menuitem' : many ? 'menuitemcheckbox' : 'menuitemradio'}
      aria-checked={item.checked}
      aria-haspopup={item.more ? 'menu' : undefined}
      aria-expanded={item.more ? beside?.id === item.id : undefined}
      disabled={item.disabled}
      className="row"
      data-apart={item.apart || undefined}
      data-danger={item.danger || undefined}
      onPointerMove={(event) => {
        // A finger on its way down the list means none of the rows it passes.
        if (event.pointerType === 'touch') return;
        const row = event.currentTarget;
        if (beside?.id === item.id) return;
        row.focus({ preventScroll: true });
        if (item.more) setBeside({ id: item.id, row });
        else if (beside) setBeside(null);
      }}
      onClick={(event) => {
        if (item.more) { setBeside({ id: item.id, row: event.currentTarget }); return; }
        onDone();
        item.run?.();
      }}
    >
      {typeof item.icon === 'string' ? <Icon name={item.icon} /> : item.icon}
      <span className="row-label">{item.label}</span>
      {item.hint && (isKeys(item.hint) ? <Keys of={item.hint} /> : <span className="row-hint">{item.hint}</span>)}
      {item.keys && !item.hint && <Keys of={item.keys} />}
      {item.checked && <Icon name="check" />}
      {item.more && <Icon name="right" size={12} />}
    </button>
  );
  return (
    <>
      <div
        ref={root}
        role="menu"
        tabIndex={-1}
        className="menu"
        onKeyDown={(event) => {
          const meant = ofMenu(items, event.nativeEvent);
          if (meant) {
            event.preventDefault();
            event.stopPropagation();
            // By its own row, which knows whether it opens another menu.
            root.current!.querySelector<HTMLElement>(`[data-id=${CSS.escape(meant.id)}]`)!.click();
            return;
          }
          const rows = [...root.current!.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)')];
          const at = rows.indexOf(document.activeElement as HTMLElement);
          if (event.key === 'ArrowDown') rows[(at + 1) % rows.length]?.focus();
          else if (event.key === 'ArrowUp') rows[(at - 1 + rows.length) % rows.length]?.focus();
          else if (event.key === 'ArrowRight' && document.activeElement?.hasAttribute('aria-haspopup')) (document.activeElement as HTMLElement).click();
          else return;
          event.preventDefault();
        }}
      >
        {parts ? <>
          {tiles.length > 0 && <div className="menu-tiles">{tiles.map(row)}</div>}
          {parts.map((part) => <div key={part[0]!.id} className="menu-part">{part.map(row)}</div>)}
        </> : items.map(row)}
      </div>
      {beside && open?.more && <Beside key={beside.id} row={beside.row} name={open.label} items={open.more} many={open.many} onDone={onDone} onBack={() => setBeside(null)} />}
    </>
  );
}

export interface Choice {
  id: string;
  label: string;
  hint?: string;
  keys?: string;
  icon?: React.ReactNode;
  checked?: boolean;
  /** Starts a new part of the list, under this name. */
  group?: string;
}

/** A field that searches a list: arrows move, Enter takes, the pointer does both. */
export function Picker({ choices, query, onQuery, onPick, placeholder, note, onBack }: {
  choices: Choice[];
  query: string;
  onQuery: (query: string) => void;
  onPick: (id: string) => void;
  placeholder: string;
  note?: string | null;
  onBack?: () => void;
}) {
  const [active, setActive] = React.useState(0);
  const input = React.useRef<HTMLInputElement>(null);
  const list = React.useRef<HTMLUListElement>(null);
  const listId = React.useId();
  useMore(list, choices.length > 0);
  React.useEffect(() => input.current?.focus({ preventScroll: true }), []);
  React.useEffect(() => setActive(0), [query]);
  const at = Math.min(active, choices.length - 1);
  React.useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  return (
    <div className="picker">
      <input
        ref={input}
        value={query}
        placeholder={placeholder}
        aria-label={placeholder}
        role="combobox"
        aria-expanded={choices.length > 0}
        aria-controls={listId}
        aria-activedescendant={choices.length ? `${listId}-${at}` : undefined}
        spellCheck={false}
        autoComplete="off" data-1p-ignore=""
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (composing(event)) return;
          if (event.key === 'Backspace' && !query && onBack) onBack();
          else if (!choices.length) return;
          else if (event.key === 'ArrowDown') setActive((at + 1) % choices.length);
          else if (event.key === 'ArrowUp') setActive((at - 1 + choices.length) % choices.length);
          else if (event.key === 'Enter') onPick(choices[at]!.id);
          else return;
          event.preventDefault();
        }}
      />
      {note && <p className="picker-note" role="status">{note}</p>}
      {choices.length > 0 && (
        <ul ref={list} id={listId} role="listbox" aria-label={placeholder}>
          {choices.map((choice, index) => (
            <React.Fragment key={choice.id}>
              {choice.group && choice.group !== choices[index - 1]?.group && <li role="presentation" className="picker-group">{choice.group}</li>}
              <li
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === at}
                className="row"
                // Not enter: a list that opens under a resting mouse keeps its own highlight.
                onPointerMove={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onPick(choice.id)}
              >
                {choice.icon}
                <span className="row-label">{choice.label}</span>
                {choice.hint && <span className="row-hint">{choice.hint}</span>}
                {choice.keys && <Keys of={choice.keys} />}
                {choice.checked && <Icon name="check" />}
              </li>
            </React.Fragment>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Safari gives a button no focus when it is clicked, and then whatever it opens
 * has nothing to give it back to. Here it is given, unless somebody is writing:
 * the buttons above a text leave the caret where it is.
 */
export function focusPressed(): void {
  document.addEventListener('click', ({ target }) => {
    const pressed = target instanceof Element ? target.closest<HTMLElement>('button, a[href], summary') : null;
    const at = document.activeElement;
    if (pressed && at !== pressed && (!at || at.contains(pressed)) && !at?.closest('[contenteditable="true"]')) pressed.focus({ preventScroll: true });
  }, true);
}

/** The browser's own dialog: it holds the focus and gives it back. */
export function Dialog({ onClose, className = '', label, children }: { onClose: () => void; className?: string; label: string; children: React.ReactNode }) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  // Before the element is gone: only a dialog that is still there gives the focus back.
  React.useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    // The first button would be next to press, and some browsers draw a ring around it. Only a question wants an answer at once.
    if (document.activeElement instanceof HTMLButtonElement && !element.classList.contains('dialog-sure')) element.focus();
    return () => element.close();
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      tabIndex={-1}
      className={`dialog ${className}`}
      aria-label={label}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      // The backdrop is the dialog's own box outside its content.
      onPointerDown={(event) => { if (event.target !== dialog.current) return; if (isNarrow() && event.pointerType !== 'mouse') swallowTap(); onClose(); }}
    >
      <Tint />
      <div className="dialog-in">{children}</div>
    </dialog>,
    document.body,
  );
}

// --- A line at the bottom that says what just happened -----------------------------

interface Note { id: number; text: string; bad?: boolean; icon?: IconName; action?: { label: string; run: () => void; /** Out of date once ⌘Z was pressed. */ steps?: boolean }; /** Once it is gone, however it went. */ onGone?: () => void; /** It is on its way out. */ leaving?: boolean }
let notes: Note[] = [];
let count = 0;
const noteListeners = new Set<() => void>();
const setNotes = (next: Note[]) => {
  notes = next;
  for (const listener of noteListeners) listener();
};

const timers = new Map<number, number>();
const lasting = (note: Note) => (note.bad || note.action ? 8000 : 3000);

/** Off the screen, and only once. */
function hush(id: number): void {
  const note = notes.find((other) => other.id === id);
  if (!note || note.leaving) return;
  window.clearTimeout(timers.get(id));
  timers.delete(id);
  setNotes(notes.map((other) => (other === note ? { ...note, leaving: true } : other)));
  window.setTimeout(() => setNotes(notes.filter((other) => other.id !== id)), still() ? 0 : 140);
  note.onGone?.();
}
const wait = (note: Note, ms: number) => { window.clearTimeout(timers.get(note.id)); timers.set(note.id, window.setTimeout(() => hush(note.id), ms)); };

/** Says it, and hands back how to stop. */
export function say(text: string, more: Omit<Note, 'id' | 'text' | 'leaving'> = {}): () => void {
  const note = { id: ++count, text, ...more };
  setNotes([...notes, note]);
  wait(note, lasting(note));
  notes.filter((other) => !other.leaving).slice(0, -3).forEach((other) => hush(other.id));
  return () => hush(note.id);
}
/** Those that offer to undo what was just gone back on some other way. */
export const hushSteps = (): void => { for (const note of notes) if (note.action?.steps) hush(note.id); };
/** Nobody loses a notice they are reaching for. */
const stay = () => { for (const timer of timers.values()) window.clearTimeout(timer); };
const goOn = () => { for (const note of notes) if (!note.leaving) wait(note, lasting(note) / 2); };

export function Notes() {
  const shown = React.useSyncExternalStore((listener) => { noteListeners.add(listener); return () => noteListeners.delete(listener); }, () => notes);
  return (
    <div className="notes" role="status" aria-live="polite" onPointerEnter={stay} onPointerLeave={goOn} onFocus={stay} onBlur={goOn}>
      {shown.map((note) => (
        <div key={note.id} className="note" data-bad={note.bad || undefined} data-leaving={note.leaving || undefined} inert={note.leaving}>
          {(note.icon ?? note.bad) && <Icon name={note.icon ?? 'warn'} />}
          <p>{note.text}</p>
          {note.action && <button type="button" onClick={() => { note.action!.run(); hush(note.id); }}>{note.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

// --- Time, said the way people say it ------------------------------------------------

const RELATIVE_FORMAT = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
// A thin line of air between figures and Han, as in the rest of the interface.
const RELATIVE = { format: (n: number, unit: Intl.RelativeTimeFormatUnit) => RELATIVE_FORMAT.format(n, unit).replace(/(\d)(?=\p{Script=Han})/gu, '$1 ') };
export function ago(date: string, now = Date.now()): string {
  const minutes = Math.trunc((Date.parse(date) - now) / 60_000);
  if (minutes > -1) return t('just now');
  if (minutes > -60) return RELATIVE.format(minutes, 'minute');
  if (minutes > -60 * 24) return RELATIVE.format(Math.trunc(minutes / 60), 'hour');
  // By the calendar: what was written last night was written yesterday.
  const days = Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 60_000 / 60 / 24);
  if (days > -7) return RELATIVE.format(days, 'day');
  return day(date);
}
const year = (date: string) => (new Date(date).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' } as const);
export const day = (date: string) => new Intl.DateTimeFormat(locale, {
  ...year(date), month: 'long', day: 'numeric',
}).format(new Date(date));
export const moment = (date: string) => new Intl.DateTimeFormat(locale, { ...year(date), month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(date));
