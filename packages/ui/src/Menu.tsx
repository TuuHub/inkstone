import { computePosition, flip, offset, shift } from '@floating-ui/dom';
import * as React from 'react';

import { moved, useMedia, useMore } from './hooks.ts';
import { Icon, type IconName } from './icons.tsx';
import { isKeys, ofMenu } from './keys.ts';
import { isSheet, SHEET } from './sheet.ts';
import { Keys } from './Tip.tsx';

/** As long as the pointer has to stay on a row before what it leads to opens: whoever only passes by sees nothing flash up. */
const OPEN_AFTER_MS = 70;
/** And as long as it may stand still on its way over there. */
const REST_MS = 260;
interface At { x: number; y: number }
/** On which side of the line from a to b a point lies, and how far. */
const side = (a: At, b: At, { x, y }: At) => (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
/** Whether the pointer lies in the triangle between where it left its row and the near edge of the menu beside it. */
export function isOnWay(from: At, now: At, menu: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>): boolean {
  const near = menu.left >= from.x ? menu.left : menu.right;
  // A little higher and lower than the menu is: no hand draws a straight line.
  const [upper, lower] = [{ x: near, y: menu.top - 12 }, { x: near, y: menu.bottom + 12 }];
  const sides = [side(from, upper, now), side(upper, lower, now), side(lower, from, now)];
  return sides.every((one) => one >= 0) || sides.every((one) => one <= 0);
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
  /** One of the few that are used most: on a phone a button over the rest. */
  tile?: boolean;
  /** Others can be checked as well, so the menu stays open for them. */
  many?: boolean;
  /** How many of them there are. */
  count?: number;
  run?: () => void;
}

/** The menu beside a row of a menu. */
function Beside({ row, name, items, onDone, onBack }: { row: HTMLElement; name: string; items: MenuItem[]; onDone: () => void; onBack: () => void }) {
  const panel = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const element = panel.current!;
    const place = () => void computePosition(row, element, { placement: 'right-start', strategy: 'fixed', middleware: [offset({ mainAxis: 4, crossAxis: -4 }), flip({ padding: 8 }), shift({ padding: 8, crossAxis: true })] })
      .then(({ x, y }) => { element.style.left = `${Math.round(x)}px`; element.style.top = `${Math.round(y)}px`; element.dataset.placed = ''; });
    place();
    // As long as the menu it lies in still comes in, places are counted from that one, and from the window after.
    const around = element.parentElement!.closest<HTMLElement>('.hang');
    const still = ({ target }: AnimationEvent) => { if (target === around) place(); };
    around?.addEventListener('animationend', still);
    return () => around?.removeEventListener('animationend', still);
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
      <Menu items={items} onDone={onDone} />
    </div>
  );
}

/** `many`: more than one of them can be checked, and it stays open meanwhile. */
export function Menu({ items, onDone, many }: { items: MenuItem[]; onDone: () => void; many?: boolean }) {
  const root = React.useRef<HTMLDivElement>(null);
  const [beside, setBeside] = React.useState<{ id: string; row: HTMLElement } | null>(null);
  /** Where the pointer last was on the row whose menu is open beside it, and how near to that menu it has come since. */
  const left = React.useRef<(At & { away: number }) | null>(null);
  const last = React.useRef<At>({ x: 0, y: 0 });
  /** The menu beside a row was opened with a key, and the pointer comes from anywhere. */
  const byKey = React.useRef(false);
  const passed = React.useRef<{ item: MenuItem; row: HTMLElement } | null>(null);
  const timer = React.useRef(0);
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  /** The row under the pointer is the one that is meant. */
  const mean = (item: MenuItem, row: HTMLElement) => {
    window.clearTimeout(timer.current);
    left.current = null;
    row.focus({ preventScroll: true });
    if (item.more) timer.current = window.setTimeout(() => { left.current = { ...last.current, away: Infinity }; setBeside({ id: item.id, row }); }, OPEN_AFTER_MS);
    else setBeside(null);
  };
  const sheet = useMedia(SHEET);
  useMore(root);
  // On a phone the menu itself: a row lit before anything was touched looks chosen.
  React.useEffect(() => { (isSheet() ? root.current : root.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? root.current?.querySelector<HTMLElement>('[role^="menuitem"]'))?.focus({ preventScroll: true }); }, []);
  const open = beside && items.find((item) => item.id === beside.id);
  // On a phone what is used most is a row of buttons, and the rest lies in parts that belong together.
  const tiles = sheet ? items.filter(({ tile }) => tile) : [];
  const parts = !sheet ? null : items.filter(({ tile }) => !tile).reduce<MenuItem[][]>((all, item) => { if (item.apart || !all.length) all.push([item]); else all.at(-1)!.push(item); return all; }, []);
  const row = (item: MenuItem) => (
    <button
      key={item.id}
      data-id={item.id}
      type="button"
      role={item.checked === undefined ? 'menuitem' : item.many ?? many ? 'menuitemcheckbox' : 'menuitemradio'}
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
        const now = { x: event.clientX, y: event.clientY };
        if (beside?.id === item.id) {
          window.clearTimeout(timer.current);
          left.current = { ...now, away: Infinity };
          byKey.current = false;
          return;
        }
        if (!moved(event)) return;
        last.current = now;
        // Then only the row it rests on is meant, and none that it passes.
        if (beside && byKey.current) {
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => { byKey.current = false; mean(item, row); }, REST_MS);
          return;
        }
        // On the way over to the menu beside it, a hand crosses the rows between. As long as it comes nearer, they are not meant.
        const box = left.current && root.current!.parentElement!.querySelector('.menu-beside')?.getBoundingClientRect();
        if (box && isOnWay(left.current!, now, box)) {
          passed.current = { item, row };
          const away = Math.max(box.left - now.x, now.x - box.right);
          if (away >= left.current!.away) return;
          left.current!.away = away;
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => mean(passed.current!.item, passed.current!.row), REST_MS);
          return;
        }
        if (document.activeElement !== row) mean(item, row);
      }}
      onClick={(event) => {
        window.clearTimeout(timer.current);
        if (item.more) { byKey.current = event.detail === 0; setBeside({ id: item.id, row: event.currentTarget }); return; }
        if (item.checked === undefined || !(item.many ?? many)) onDone();
        item.run?.();
      }}
    >
      {typeof item.icon === 'string' ? <Icon name={item.icon} /> : item.icon}
      <span className="row-label">{item.label}</span>
      {item.count !== undefined && <>{' '}<span className="row-count">{item.count}</span></>}
      {item.hint && (isKeys(item.hint) ? <Keys of={item.hint} /> : <span className="row-hint">{item.hint}</span>)}
      {item.keys && !item.hint && <Keys of={item.keys} />}
      {item.checked && <Icon name="check" />}
      {item.more && <Icon name="right" small />}
    </button>
  );
  return (
    <>
      <div
        ref={root}
        // Over there, or gone altogether: whatever was passed on the way is not meant any more.
        onPointerLeave={() => { window.clearTimeout(timer.current); left.current = null; }}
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
      {beside && open?.more && <Beside key={beside.id} row={beside.row} name={open.label} items={open.more} onDone={onDone} onBack={() => setBeside(null)} />}
    </>
  );
}
