// Lays what a person changed over what a widget draws, again every time it draws.
// It runs in the frame, in every page that has changes. Nothing of the widget is
// rewritten: take this away and it is as it was written.

import type { Change, Changes, Sign } from '../src/changes.ts';

export interface Laid {
  readonly list: Change[];
  /** How wide what was moved is laid out. */
  width: number;
  /** Other changes in place of these. */
  set(list: Change[]): void;
  /** The thing a change is about, if it is there. */
  find(change: Change): HTMLElement | SVGElement | null;
  /** How this thing will be known again. */
  sign(element: Element): Sign;
  /** Says which thing a change that was just made is about. */
  bind(change: Change, element: Element): void;
  apply(): void;
  /** Takes all of them off until the next `apply`. */
  off(): void;
  /** What the widget wrote there, whatever is shown now. */
  written(node: Text): string;
  /** Says that a change of the words in this place is about these, whatever they say by now. */
  take(node: Text): void;
  /** Those whose thing is not to be found. */
  lost(): Change[];
  /** Somebody is about to change things: shown as large as it is drawn. */
  hold(): void;
}

declare global {
  interface Window { __changes?: Changes; __laid?: Laid }
}

const GEO = ['d', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'points', 'href'];
const AGAIN = 300;
type Drawn = HTMLElement | SVGElement;

/** What stands side by side in a value, `calc(1px + 2%)` as one. */
const parts = (value: string): string[] => (value === 'none' ? [] : value.match(/(?:[^\s(]|\([^)]*\))+/gu) ?? []);
/** Moved on from where the widget itself moved it: what is in the middle of something is often half of itself further up. */
const shifted = (from: string, dx: number, dy: number): string => {
  const [x, y = '0px', ...z] = parts(from);
  return x === undefined ? `${dx}px ${dy}px` : [`calc(${x} + ${dx}px)`, `calc(${y} + ${dy}px)`, ...z].join(' ');
};

function create(): Laid {
  let list: Change[] = window.__changes?.list ?? [];
  let held = false;
  /** What a widget wrote, where something else is shown. */
  const originals = new WeakMap<Text, string>();
  /** Words that a change was laid over. The same node is still them, whatever is written there since. */
  const taken = new WeakSet<Text>();
  let back: (() => void)[] = [];
  let lost: Change[] = [];
  const bound = new Map<Change, Drawn>();
  const tried = new Map<Change, number>();
  /** When the page last drew something, and the next look that is due for it. */
  let stirred = 0;
  let again = 0;
  const made = new Map<string, HTMLElement>();
  const over = document.createElement('div');
  over.dataset.inkstoneAdded = '';
  over.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0';

  const textOf = (element: Element) => {
    let said = '';
    const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node: Node | null; (node = walk.nextNode());) said += originals.get(node as Text) ?? (node as Text).data;
    return said.replace(/\s+/gu, ' ').trim().slice(0, 120);
  };
  // Where a thing is put is part of knowing it again, in SVG and in HTML.
  const geoOf = (element: Drawn) => [...GEO.map((name) => element.getAttribute(name)), ...(['left', 'top', 'right', 'bottom'] as const).map((name) => element.style?.[name] || null)].filter((value) => value !== null).join('|').slice(0, 200);
  const dataOf = (element: Drawn) => Object.entries(element.dataset ?? {}).map(([name, value]) => `${name}=${value}`).join('|');
  const pathOf = (element: Element) => {
    const steps: string[] = [];
    for (let at: Element | null = element; at && at !== document.body; at = at.parentElement) {
      let index = 0;
      for (let before = at.previousElementSibling; before; before = before.previousElementSibling) if (before.localName === at.localName) index += 1;
      steps.unshift(`${at.localName}:${index}`);
    }
    return steps.join('/');
  };
  const sign = (element: Drawn): Sign => ({ tag: element.localName, ...(element.id ? { id: element.id } : {}), cls: element.getAttribute('class') ?? '', geo: geoOf(element), text: textOf(element), data: dataOf(element), path: pathOf(element) });

  const score = (element: Drawn, at: Sign) => {
    if (at.text && textOf(element) !== at.text) return -1;
    return (at.id && element.id === at.id ? 8 : 0) + (at.text ? 4 : 0) + (at.geo && geoOf(element) === at.geo ? 4 : 0)
      + (at.data && dataOf(element) === at.data ? 3 : 0) + (at.cls && element.getAttribute('class') === at.cls ? 1 : 0) + (pathOf(element) === at.path ? 3 : 0);
  };
  function resolve(at: Sign): Drawn | null {
    const all = [...document.body.getElementsByTagName(at.tag)] as Drawn[];
    // A name that only one thing has says which it is, whatever that says by now.
    const named = at.id ? all.filter((element) => element.id === at.id) : [];
    if (named.length === 1) return named[0]!;
    let best: Drawn | null = null;
    let top = 2;
    let ties = 0;
    for (const element of all) {
      const points = score(element, at);
      if (points > top) { best = element; top = points; ties = 0; } else if (points === top && best) ties += 1;
    }
    // Two that look the same and neither where it was: better to say so than to change the wrong one.
    if (best) return ties && pathOf(best) !== at.path ? null : best;
    // Its words were written anew. It is still the same thing if it stands where it stood.
    const there = at.geo ? all.filter((element) => geoOf(element) === at.geo && (element.getAttribute('class') ?? '') === at.cls) : [];
    return there.length === 1 ? there[0]! : null;
  }

  // What the widget wrote over what was put there is its own, and stays when this is taken off.
  const set = (element: Drawn, name: string, value: string) => {
    const read = () => [element.style.getPropertyValue(name), element.style.getPropertyPriority(name)] as const;
    const [was, how] = read();
    element.style.setProperty(name, value, 'important');
    const [put, weight] = read();
    back.push(() => {
      const [is, now] = read();
      if (is !== put || now !== weight) return;
      if (was) element.style.setProperty(name, was, how); else element.style.removeProperty(name);
    });
  };
  const off = () => { for (const undo of back.splice(0).reverse()) undo(); };

  function arrow(element: HTMLElement, { x, y, w, h, ink }: Extract<Change, { op: 'add' }>) {
    element.style.cssText = `position:absolute;z-index:5;left:${Math.min(x, x + w)}px;top:${Math.min(y, y + h)}px;width:${Math.abs(w)}px;height:${Math.abs(h)}px;pointer-events:none;color:var(--color-text-primary,#1f1e1d)`;
    if (ink) element.style.color = ink;
    const [fromX, fromY] = [w < 0 ? -w : 0, h < 0 ? -h : 0];
    const [toX, toY, turn] = [fromX + w, fromY + h, Math.atan2(h, w)];
    const wing = (by: number) => `${toX - 11 * Math.cos(turn + by)},${toY - 11 * Math.sin(turn + by)}`;
    const drawn = `<svg style="display:block;overflow:visible" width="1" height="1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M${fromX} ${fromY}L${toX} ${toY}M${wing(0.45)}L${toX},${toY}L${wing(-0.45)}"/></svg>`;
    if (element.innerHTML !== drawn) element.innerHTML = drawn;
  }

  function added(change: Extract<Change, { op: 'add' }>): HTMLElement {
    let element = made.get(change.key);
    if (!element) {
      element = document.createElement('div');
      element.dataset.inkstoneAdd = change.key;
      made.set(change.key, element);
    }
    if (element.parentElement !== over) over.append(element);
    if (change.kind === 'arrow') { arrow(element, change); return element; }
    if (element.textContent !== change.text) element.textContent = change.text;
    const box = change.kind === 'box';
    element.style.cssText = `position:absolute;z-index:5;box-sizing:border-box;left:${change.x}px;top:${change.y}px;width:${change.w}px;height:${change.h}px;display:flex;align-items:center;justify-content:center;font:600 14px/1.4 var(--font-sans,system-ui,sans-serif);white-space:${box ? 'normal' : 'nowrap'};text-align:center;`
      + `color:var(--color-text-primary,#1f1e1d);${box ? 'border-radius:8px;border:1px solid var(--color-border-primary,#1f1e1d66);background:var(--color-background-primary,#fff);' : ''}`;
    if (change.fill) element.style.background = change.fill;
    if (change.ink) element.style.color = change.ink;
    return element;
  }

  const observer = new MutationObserver((records) => {
    stirred = performance.now();
    // What the widget wrote in words that show something else is what it says there now, also where it is the very same.
    for (const { type, target } of records) if (type === 'characterData' && originals.has(target as Text)) originals.set(target as Text, (target as Text).data);
    apply();
  });
  const watch = () => observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', 'class', 'd', 'x', 'y'] });
  /** What was put somewhere is laid out as wide as it was then, and the whole is shown to scale. */
  function scale() {
    const moved = list.some((one) => one.op === 'add' || (one.op === 'box' && Boolean(one.dx || one.dy || one.w || one.sx)));
    const next = moved && !held && window.__changes && innerWidth ? String(innerWidth / laid.width) : '';
    if (document.documentElement.style.zoom !== next) document.documentElement.style.zoom = next;
  }

  function apply() {
    observer.disconnect();
    off();
    lost = [];
    const keys = new Set<string>();
    if (list.some((one) => one.op === 'add') && !over.isConnected) document.documentElement.append(over);
    for (const change of list) {
      if (change.op === 'add') {
        keys.add(change.key);
        bound.set(change, added(change));
        continue;
      }
      // The same node is the same thing, whatever the widget's script writes in it.
      let element = bound.get(change);
      if (!element?.isConnected) {
        bound.delete(change);
        // Looking through the whole page is not done sixty times a second for something that is not there.
        const last = tried.get(change) ?? -AGAIN;
        if (performance.now() - last >= AGAIN) {
          element = resolve(change.at) ?? undefined;
          if (element) { bound.set(change, element); tried.delete(change); } else tried.set(change, performance.now());
        } else {
          element = undefined;
          // Drawn since it was looked for, and maybe for the last time.
          if (stirred > last) again ||= window.setTimeout(() => { again = 0; apply(); }, last + AGAIN - performance.now());
        }
      }
      if (!element) { lost.push(change); continue; }
      if (change.op === 'text') {
        const node = [...element.childNodes].filter((one): one is Text => one.nodeType === Node.TEXT_NODE)[change.index];
        if (!node || (!taken.has(node) && node.data !== change.from && node.data !== change.to)) { lost.push(change); continue; }
        const { from, to } = change;
        // Of two that say something else there, the first came upon what the widget wrote.
        if (!originals.has(node)) originals.set(node, node.data === to && !taken.has(node) ? from : node.data);
        taken.add(node);
        node.data = to;
        back.push(() => { if (node.data === to) node.data = originals.get(node) ?? from; originals.delete(node); });
      } else if (change.op === 'box') {
        if (change.dx || change.dy) {
          if (getComputedStyle(element).display === 'inline') set(element, 'display', 'inline-block');
          set(element, 'translate', shifted(getComputedStyle(element).translate, change.dx, change.dy));
        }
        if (change.w !== undefined && change.h !== undefined) { set(element, 'width', `${change.w}px`); set(element, 'height', `${change.h}px`); set(element, 'box-sizing', 'border-box'); set(element, 'flex', 'none'); }
        if (change.sx !== undefined) {
          const [x = 1, y = x] = parts(getComputedStyle(element).scale).map(Number);
          set(element, 'scale', `${x * change.sx} ${y * (change.sy ?? change.sx)}`);
        }
      } else if (change.op === 'color') set(element, change.prop, change.value);
      else set(element, 'display', 'none');
    }
    for (const [key, element] of made) if (!keys.has(key)) element.remove();
    scale();
    watch();
  }

  const laid: Laid = {
    get list() { return list; },
    width: window.__changes?.width ?? innerWidth,
    set(next) {
      // What one was of is what its like is of, also where the widget has written it anew since and it could not be found again.
      const held = new Map([...bound].flatMap(([one, element]) => (one.op === 'add' ? [] : [[JSON.stringify(one.at), element]])));
      observer.disconnect(); off(); bound.clear(); tried.clear();
      list = next;
      for (const one of list) { const element = one.op === 'add' ? undefined : held.get(JSON.stringify(one.at)); if (element) bound.set(one, element); }
      apply();
    },
    find: (change) => { const element = bound.get(change); return element?.isConnected ? element : null; },
    sign: (element) => sign(element as Drawn),
    bind: (change, element) => { bound.set(change, element as Drawn); },
    apply,
    off: () => { observer.disconnect(); off(); },
    written: (node) => originals.get(node) ?? node.data,
    take: (node) => { taken.add(node); },
    lost: () => lost,
    hold: () => { held = true; scale(); },
  };
  const begin = () => {
    apply();
    // What a script draws later than this is found when it comes.
    addEventListener('load', () => apply(), { once: true });
  };
  if (document.body) begin();
  else addEventListener('DOMContentLoaded', begin, { once: true });
  addEventListener('resize', scale);
  return laid;
}

/** The one there is in this page. */
export const lay = (): Laid => (window.__laid ??= create());
