// The page's half of the talk with a widget in its frame; the other half is
// frame.ts. A widget stands and has its room without any of this. With it, it
// goes with the light of the page and grows when something in it opens.

import { MOST, SANDBOX, WIDTHS } from './room.ts';

export { asChanges, changesIn, mergeChanges, withChanges, withoutChanges, type Change, type Changes } from './changes.ts';
export { codeIn, kindOf, runs, titleOf, type Kind } from './code.ts';
export { roomFor, SANDBOX, WIDTHS } from './room.ts';

export type Light = 'light' | 'dark';
type Said = { type?: string; is?: 'here' | 'drawn' | 'whole' | 'drawing' | 'size' | 'error' | 'large' | 'close'; board?: boolean; height?: number; fills?: boolean; active?: boolean; message?: string; line?: number; drawing?: unknown };

const TALK = 'inkstone-widget';
const RUNAWAY = { gap: 150, ms: 2500 };

/** The page of a board that draws it, in place of the one with what was drawn (core/src/server/widgets.ts). */
const whole = (address: string) => { const [page, said] = address.split('#'); return `${page}?whole${said ? `#${said}` : ''}`; };

export interface Held {
  light(now: Light): void;
  /** The code it had before, for one that can show what changed since, as a board does. Null: it is to show itself alone again. */
  against(code: string | null): void;
  stop(): void;
}

/**
 * Listens to one that is in the page. How tall it is comes from the style it was
 * given (`roomFor`); it goes beyond that when it grows by itself, and back when
 * the reader closed something. One with `data-height` or `data-fills` keeps the
 * height it has.
 */
export function hold(frame: HTMLIFrameElement, { light, onTrouble, onBoard, onDrawn }: {
  light?: Light;
  onTrouble?: (message: string, line?: number) => void;
  /** It is a board. */
  onBoard?: () => void;
  /** All of it is there to be seen. */
  onDrawn?: () => void;
} = {}): Held {
  let now = light ?? lightBehind(frame);
  let growth = { since: 0, last: 0 };
  let width = frame.clientWidth;
  const given = frame.style.height;
  let before: string | null = null;
  /** The page that draws has been asked for. */
  let drawing = false;
  const show = () => {
    // Else a browser paints a ground behind it that is not the page's.
    frame.style.colorScheme = now;
    // `opens`: what asks to be seen large is put over the window here.
    frame.contentWindow?.postMessage({ type: TALK, theme: now, opens: true }, '*');
    if (before !== null) frame.contentWindow?.postMessage({ type: TALK, held: before }, '*');
  };
  const follow = ({ height = 0, active }: Said) => {
    if (frame.dataset.height || frame.dataset.fills !== undefined) return;
    const next = Math.min(Math.ceil(height), MOST);
    const here = frame.clientHeight;
    if (next < 8 || Math.abs(next - here) < 2) return;
    // Only by what the reader does, or something that comes and goes would push the text about. One nobody has measured yet has no height to keep to.
    if (next < here && !active && !frame.style.aspectRatio) return;
    if (next > here) {
      // What grows because its frame did never stops.
      const time = performance.now();
      if (time - growth.last > RUNAWAY.gap) growth.since = time;
      growth.last = time;
      if (time - growth.since > RUNAWAY.ms) { frame.dataset.fills = ''; frame.style.height = given; return; }
    }
    frame.style.height = `${next}px`;
  };
  const hear = ({ source, data }: MessageEvent<Said | null>) => {
    if (source !== frame.contentWindow || data?.type !== TALK) return;
    if (data.board) onBoard?.();
    if (data.is === 'here') show();
    // Put there without a step that Back would go through.
    else if (data.is === 'whole') { if (before !== null && !drawing) { drawing = true; frame.contentWindow?.location.replace(whole(frame.src)); } }
    else if (data.is === 'drawn') onDrawn?.();
    // Only on a press in it, or a widget could put itself over the page whenever it liked. A press anywhere makes the page
    // active, and only one in the frame gives it the focus, which it has lost once one is over the window: so one at a time.
    // A browser that does not say whether it is active is not refused.
    else if (data.is === 'large') { if (navigator.userActivation?.isActive !== false && document.activeElement === frame) openLarge(frame, now, before); }
    else if (data.is === 'size') follow(data);
    else if (data.is === 'error') onTrouble?.(String(data.message ?? ''), typeof data.line === 'number' && data.line > 0 ? data.line : undefined);
  };
  // As wide as it was a moment ago it had another height.
  const sizes = new ResizeObserver(() => {
    if (frame.clientWidth === width) return;
    width = frame.clientWidth;
    growth = { since: 0, last: 0 };
    if (frame.style.height !== given) frame.style.height = given;
  });
  addEventListener('message', hear);
  sizes.observe(frame);
  show();
  return {
    light: (next) => { if (next !== now) { now = next; show(); } },
    against: (code) => {
      if (code === before) return;
      before = code;
      frame.contentWindow?.postMessage({ type: TALK, held: code }, '*');
      // What it grew by to show that goes with it.
      if (code === null) frame.style.height = given;
    },
    stop: () => { removeEventListener('message', hear); sizes.disconnect(); },
  };
}

/** The same widget over all of the window, until it says it is done with, or Escape or Back does. `earlier`: what it is held against there too. */
function openLarge(from: HTMLIFrameElement, light: Light, earlier: string | null): void {
  const over = document.createElement('dialog');
  const frame = document.createElement('iframe');
  over.setAttribute('aria-label', from.title);
  // The page it stands in may say things of every dialog and frame, so all is said here.
  over.style.cssText = `position:fixed;inset:0;box-sizing:border-box;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;background:Canvas;color-scheme:${light}`;
  frame.setAttribute('sandbox', SANDBOX);
  frame.title = from.title;
  frame.style.cssText = `display:block;width:100%;height:100%;max-width:none;margin:0;border:0;border-radius:0;color-scheme:${light}`;
  const [page, said] = from.src.split('#');
  const lang = new URLSearchParams(said).get('lang');
  const address = `${page}#large&theme=${light}${lang ? `&lang=${lang}` : ''}`;
  frame.src = earlier === null ? address : whole(address);
  const hear = ({ source, data }: MessageEvent<Said | null>) => {
    if (source !== frame.contentWindow || data?.type !== TALK) return;
    if (data.is === 'here' && earlier !== null) frame.contentWindow?.postMessage({ type: TALK, held: earlier }, '*');
    else if (data.is === 'close') over.close();
  };
  addEventListener('message', hear);
  over.addEventListener('close', () => {
    removeEventListener('message', hear);
    over.remove();
    from.focus({ preventScroll: true });
  });
  over.append(frame);
  document.body.append(over);
  over.showModal();
}

/** What is behind it: said by its colour, whatever way the page has of being dark. */
export function lightBehind(element: Element): Light {
  const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  for (let at: Element | null = element.parentElement; at; at = at.parentElement) {
    dot.clearRect(0, 0, 1, 1);
    dot.fillStyle = getComputedStyle(at).backgroundColor;
    dot.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0, there = 0] = dot.getImageData(0, 0, 1, 1).data;
    if (there > 127) return red * 0.3 + green * 0.59 + blue * 0.11 < 128 ? 'dark' : 'light';
  }
  return getComputedStyle(document.documentElement).colorScheme.includes('dark') && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Holds every widget in the page, those that come later too, and each goes with what is behind it. */
export function holdAll(selector: string): { stop(): void } {
  const held = new Map<HTMLIFrameElement, Held>();
  const look = () => {
    for (const [frame, one] of held) if (!frame.isConnected) { one.stop(); held.delete(frame); }
    for (const frame of document.querySelectorAll<HTMLIFrameElement>(selector)) {
      const light = lightBehind(frame);
      const one = held.get(frame);
      if (one) one.light(light);
      else held.set(frame, hold(frame, { light }));
    }
  };
  let timer = 0;
  const soon = () => { clearTimeout(timer); timer = window.setTimeout(look, 60); };
  // The page turns dark, or shows another post without being loaded again. One observer sees each element in one way only, so there are two.
  const [dress, watch] = [new MutationObserver(soon), new MutationObserver(soon)];
  const device = matchMedia('(prefers-color-scheme: dark)');
  const begin = () => {
    look();
    for (const element of [document.documentElement, document.body]) dress.observe(element, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-mode'] });
    watch.observe(document.body, { childList: true, subtree: true });
    device.addEventListener('change', soon);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', begin, { once: true });
  else begin();
  return {
    stop: () => {
      removeEventListener('DOMContentLoaded', begin);
      dress.disconnect();
      watch.disconnect();
      device.removeEventListener('change', soon);
      clearTimeout(timer);
      for (const one of held.values()) one.stop();
      held.clear();
    },
  };
}

// --- How tall it is -------------------------------------------------------------------------------

const PATIENCE = 8000;
const LEAST = 48;
type Size = { height: number; fills: boolean };

/**
 * The height that shows all of it at one width. What flows is as tall as its
 * content. What is sized by its window has to be told from that: it is asked in
 * a window of one pixel, where only the content is left. Null when nothing is.
 * `still`: that its window makes no difference is known from another width.
 */
async function heightAt(room: number, ask: (height: number) => Promise<Size>, still = false): Promise<{ height: number | null; still?: boolean }> {
  if (still) return { height: (await ask(1)).height };
  const first = await ask(room);
  const inRoom = first.height <= room + 1;
  if (inRoom && !first.fills) return { height: first.height < 1 ? null : first.height };
  const alone = (await ask(1)).height;
  if (alone < Math.max(LEAST, inRoom ? room * 0.3 : 0)) return { height: inRoom ? null : first.height };
  const inside = (await ask(alone)).height;
  if (inside <= alone + 1) return { height: alone, still: !inRoom && Math.abs(first.height - alone) < 2 };
  // Part of it goes with the window, c + k × window: the window it just fits.
  const share = (inside - alone) / (alone - 1);
  const fits = Math.ceil((alone - share) / (1 - share));
  if (share < 0.9 && fits <= MOST && (await ask(fits)).height <= fits + 1) return { height: fits };
  return { height: inRoom ? null : first.height };
}

/**
 * Looks at a widget where nobody sees it. `page`: its address. How tall it is at
 * each width, or nothing when it takes what it is given. `onDrawing`: gets what a
 * board drew, which another page can show as it is. Null where it cannot.
 */
export async function measure(page: string, widths: readonly number[] = WIDTHS, onDrawing: (drawing: unknown) => void = () => undefined): Promise<number[]> {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;top:0;left:0;border:0;visibility:hidden;pointer-events:none;z-index:-1';
  let answer: ((size: Size) => void) | null = null;
  let [begun, drew] = [(_board: boolean) => {}, () => {}];
  const here = new Promise<boolean>((done) => { begun = done; });
  const drawing = new Promise<void>((done) => { drew = done; });
  const hear = ({ source, data }: MessageEvent<Said | null>) => {
    if (source !== frame.contentWindow || data?.type !== TALK) return;
    if (data.is === 'here') begun(data.board === true);
    if (data.is === 'drawing') { onDrawing(data.drawing); drew(); }
    if (data.is === 'size') answer?.({ height: Math.ceil(data.height ?? 0), fills: data.fills === true });
  };
  addEventListener('message', hear);
  let timer = 0;
  const late = new Promise<never>((_, fail) => { timer = window.setTimeout(() => fail(new Error('The widget does not answer')), PATIENCE); });
  late.catch(() => undefined);
  const ask = async (height: number): Promise<Size> => {
    frame.style.height = `${height}px`;
    const said = new Promise<Size>((done) => { answer = done; });
    frame.contentWindow?.postMessage({ type: TALK, height }, '*');
    return await Promise.race([said, late]);
  };
  try {
    const at = (width: number, still?: boolean) => {
      frame.style.width = `${width}px`;
      return heightAt(Math.round((width * 9) / 16), ask, still);
    };
    // At a usual width first: one that has no height there has none anywhere.
    const usual = widths[Math.floor(widths.length / 2)]!;
    frame.style.width = `${usual}px`;
    frame.style.height = `${Math.round((usual * 9) / 16)}px`;
    frame.src = `${page}#measure`;
    document.body.append(frame);
    const board = await Promise.race([here, late]);
    // It waits for its letters, and has no height until it is drawn. One that was made before this was said never says it.
    if (board) await Promise.race([drawing, new Promise((done) => { setTimeout(done, PATIENCE / 2); })]);
    const one = await at(usual);
    if (one.height === null) return [];
    const all: number[] = [];
    for (const width of widths) all.push(Math.min(MOST, (width === usual ? one : await at(width, one.still)).height ?? Math.round((width * 9) / 16)));
    return all;
  } finally {
    clearTimeout(timer);
    removeEventListener('message', hear);
    frame.remove();
  }
}
