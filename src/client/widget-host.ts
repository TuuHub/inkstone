// The page's half of the talk with a widget in its frame; the other half is
// server/widgets/frame.ts. A widget stands and has its room without any of
// this. With it, it goes with the light of the page and grows when something in
// it opens.

export type Light = 'light' | 'dark';
type Said = { type?: string; is?: 'here' | 'size' | 'error'; height?: number; fills?: boolean; active?: boolean; message?: string; line?: number };

const TALK = 'inkstone-widget';
const MOST = 8000;
const RUNAWAY = { gap: 150, ms: 2500 };

export interface Held { light(now: Light): void; stop(): void }

/**
 * Listens to one that is in the page. How tall it is comes from the style it was
 * given (shared/text/widgets.ts); it goes beyond that when it grows by itself,
 * and back when the reader closed something.
 */
export function hold(frame: HTMLIFrameElement, { light, onTrouble }: { light: Light; onTrouble?: (message: string, line?: number) => void }): Held {
  let now = light;
  let growth = { since: 0, last: 0 };
  let width = frame.clientWidth;
  const given = frame.style.height;
  const show = () => {
    // Else a browser paints a ground behind it that is not the page's.
    frame.style.colorScheme = now;
    frame.contentWindow?.postMessage({ type: TALK, theme: now }, '*');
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
    if (data.is === 'here') show();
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
    stop: () => { removeEventListener('message', hear); sizes.disconnect(); },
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

/** Looks at a widget where nobody sees it. How tall it is at each width, or nothing when it takes what it is given. */
export async function measure(page: string, widths: readonly number[]): Promise<number[]> {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;top:0;left:0;border:0;visibility:hidden;pointer-events:none;z-index:-1';
  let answer: ((size: Size) => void) | null = null;
  let begun = () => {};
  const here = new Promise<void>((done) => { begun = done; });
  const hear = ({ source, data }: MessageEvent<Said | null>) => {
    if (source !== frame.contentWindow || data?.type !== TALK) return;
    if (data.is === 'here') begun();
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
    await Promise.race([here, late]);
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
