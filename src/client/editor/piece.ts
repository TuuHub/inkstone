// One block as readers will see it. What Inkstone draws stands in the text
// itself, behind a border no style crosses, in the letters and colours around
// it. What the site draws comes in a frame of its own, so that its styles stay
// in there and none of its scripts can reach the writer's session.

import type { Drawn } from '../../shared/blocks/draw.ts';
import type { PieceAnswer } from '../../shared/outside.ts';
import { t } from '../../shared/words.ts';
import { api, Refused } from '../api.ts';
import { isDark, onDark } from '../theme.ts';
import { isElsewhere } from './clean.ts';

// --- Answers, kept in this browser too: a text opens the way it was closed ---------

interface Kept { answer: PieceAnswer; tall: number }

const SHELF = 'pieces';
const KEEP = 120;
const asked = new Map<string, Promise<PieceAnswer>>();

async function addressOf(key: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  return `/pieces/${[...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

async function kept(key: string): Promise<Kept | null> {
  const found = await caches.open(SHELF).then(async (shelf) => shelf.match(await addressOf(key))).catch(() => null);
  return found ? await found.json() as Kept : null;
}

async function keep(key: string, value: Kept): Promise<void> {
  const shelf = await caches.open(SHELF);
  const address = await addressOf(key);
  await shelf.delete(address);
  await shelf.put(address, Response.json(value));
  // The oldest come first.
  const all = await shelf.keys();
  await Promise.all(all.slice(0, Math.max(0, all.length - KEEP)).map((request) => shelf.delete(request)));
}

/** Asks once per visit. A failure is not an answer. */
function ask(key: string, node: object, lang: string): Promise<PieceAnswer> {
  const running = asked.get(key);
  if (running) return running;
  const answer = api.piece(node, lang);
  asked.set(key, answer);
  answer.catch(() => asked.delete(key));
  return answer;
}

// --- The view ----------------------------------------------------------------------

/** What the page around a piece is, whatever the site's styles make of pages. */
const PAGE = 'html,body{height:auto!important;min-height:0!important;margin:0!important;padding:0!important;overflow:hidden!important;background:none!important}body{display:flow-root!important}';
/** While typing, how long to wait for the next letter. */
const PAUSE = 250;

/** In the shadow: what is drawn there is looked at, not used. */
const STILL = ':host{display:block}.page[hidden]{display:none}.page{display:flow-root}.page>:first-child{margin-block:0!important}iframe,video,audio,a,button{pointer-events:none}';

/** How Inkstone draws it, and what to say while there is nothing to see. */
export interface Drawing extends Drawn { name: string; isBlank: boolean }

export type PieceState = 'waiting' | 'shown' | 'plain';

export class PieceView {
  readonly dom = document.createElement('div');
  private frame: HTMLIFrameElement | null = null;
  /** Where Inkstone's own drawing goes. */
  private own: HTMLElement | null = null;
  private drawn: Drawing | null = null;
  private last = '';
  private note = document.createElement('p');
  private key = '';
  private answer: PieceAnswer | null = null;
  private styles = '';
  private tall = 0;
  private ready = false;
  private typing = 0;
  private settling = 0;
  private sizes: ResizeObserver | null = null;
  private stop: (() => void)[] = [];

  constructor(private lang: string) {
    this.dom.className = 'ed-piece';
    this.dom.contentEditable = 'false';
    this.dom.dataset.state = 'waiting' satisfies PieceState;
    this.note.className = 'ed-piece-note';
    const hear = (event: MessageEvent) => {
      const height = Number((event.data as { height?: unknown } | null)?.height);
      if (event.source === this.frame?.contentWindow && this.answer && 'frame' in this.answer && height > 0) this.size(height);
    };
    const again = () => { if (this.asks && (this.dom.dataset.state === 'plain' || this.own)) this.look(this.node, this.key, true); };
    window.addEventListener('message', hear);
    window.addEventListener('online', again);
    this.stop.push(() => window.removeEventListener('message', hear), () => window.removeEventListener('online', again), onDark(() => this.dress()));
  }

  private node: object = {};
  private asks = false;

  /** `asks`: the site has a look of its own for it. `drawn`: how Inkstone draws it, if it knows how. */
  show(node: object, asks: boolean, drawn: Drawing | null): void {
    this.drawn = drawn;
    this.asks = asks;
    window.clearTimeout(this.typing);
    if (!asks) {
      this.key = '';
      this.draw();
      return;
    }
    const key = JSON.stringify([this.lang, node]);
    if (key === this.key) return;
    const first = !this.key;
    this.key = key;
    this.node = node;
    if (first || asked.has(key)) this.look(node, key, true);
    else this.typing = window.setTimeout(() => this.look(node, key, false), PAUSE);
  }

  private look(node: object, key: string, fromShelf: boolean): void {
    const current = () => key === this.key;
    let heard = false;
    const shelf = fromShelf ? kept(key).catch(() => null) : Promise.resolve(null);
    void shelf.then((found) => { if (found && current() && !heard) this.put(found.answer, found.tall); });
    ask(key, node, this.lang).then((answer) => {
      heard = true;
      if (current()) this.put(answer, 0);
    }).catch(async (error: unknown) => {
      if (await shelf || !current()) return;
      if (this.drawn) this.draw();
      else this.say(error instanceof Refused ? t('No preview') : t('Offline, no preview'), false);
    });
  }

  /** Inkstone's own drawing: there at once, with or without a network. */
  private draw(): void {
    const { drawn } = this;
    if (!drawn) { this.say('', false); return; }
    this.frame?.remove();
    this.frame = null;
    this.answer = null;
    if (!this.own) {
      this.own = document.createElement('div');
      this.own.className = 'ed-piece-own';
      const page = document.createElement('div');
      page.className = 'page';
      this.own.attachShadow({ mode: 'open' }).append(document.createElement('style'), page);
      this.dom.prepend(this.own);
      this.last = '';
    }
    const root = this.own.shadowRoot!;
    const page = root.querySelector<HTMLElement>('.page')!;
    this.dress();
    // The same as before stays as it is: a film does not start over.
    if (drawn.css + drawn.html !== this.last) {
      this.last = drawn.css + drawn.html;
      root.querySelector('style')!.textContent = STILL + drawn.css;
      const box = document.createElement('template');
      box.innerHTML = drawn.html;
      for (const frame of box.content.querySelectorAll('iframe')) if (!isElsewhere(frame.getAttribute('src'))) frame.remove();
      page.replaceChildren(box.content);
    }
    const isEmpty = drawn.isBlank || (!page.textContent.trim() && !page.querySelector('img, video, audio, iframe, svg') && page.firstElementChild?.childElementCount === 0);
    page.hidden = isEmpty;
    this.own.toggleAttribute('data-blank', isEmpty);
    this.own.dataset.name = drawn.name;
    this.dom.dataset.state = 'shown' satisfies PieceState;
    this.tell(drawn.problem ?? '', true);
  }

  private put(answer: PieceAnswer, tall: number): void {
    const same = JSON.stringify(answer) === JSON.stringify(this.answer);
    this.own?.remove();
    this.own = null;
    this.answer = answer;
    if (!('html' in answer) && !('frame' in answer)) {
      this.say(answer.problem, true);
      return;
    }
    if (!same) {
      const kind = 'html' in answer ? 'html' : 'frame';
      if (this.frame?.dataset.kind !== kind) this.build(kind, tall);
      else if (kind === 'html') this.fill();
      this.dress();
      this.remember();
    }
    // Its place is known, or it measures itself first: no jump by way of nothing.
    if (tall || 'frame' in answer) this.dom.dataset.state = 'shown' satisfies PieceState;
    this.tell(answer.problem ?? '', true);
  }

  private say(message: string, bad: boolean): void {
    this.dom.dataset.state = 'plain' satisfies PieceState;
    for (const element of [this.frame, this.own]) element?.remove();
    this.frame = this.own = null;
    this.answer = null;
    this.tell(message, bad);
  }

  private tell(message: string, bad: boolean): void {
    this.note.textContent = message;
    this.note.toggleAttribute('data-bad', bad);
    if (message) this.dom.append(this.note);
    else this.note.remove();
  }

  private build(kind: 'html' | 'frame', tall: number): void {
    this.frame?.remove();
    this.ready = false;
    this.tall = tall;
    const frame = document.createElement('iframe');
    frame.dataset.kind = kind;
    frame.title = t('Preview');
    frame.tabIndex = -1;
    if (kind === 'html') {
      // No scripts, so being let in from here costs nothing.
      frame.setAttribute('sandbox', 'allow-same-origin');
      frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>`;
      // Also when the browser starts the frame over, having been moved.
      frame.addEventListener('load', () => { this.ready = true; this.styles = ''; this.fill(); this.dress(); });
    } else {
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-presentation');
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
    }
    if (tall) frame.style.height = `${tall}px`;
    this.frame = frame;
    this.dom.prepend(frame);
  }

  /** Swaps what is inside without starting the frame over, so nothing blinks. */
  private fill(): void {
    const page = this.ready ? this.frame?.contentDocument : null;
    if (!page?.body || !this.answer || !('html' in this.answer)) return;
    const box = page.createElement('template');
    box.innerHTML = this.answer.html;
    const styles = [...box.content.querySelectorAll('style, link[rel~="stylesheet"]')];
    const source = styles.map((style) => style.outerHTML).join('');
    for (const style of styles) style.remove();
    if (source !== this.styles || !page.head.childElementCount) {
      this.styles = source;
      const last = page.createElement('style');
      last.textContent = PAGE;
      page.head.replaceChildren(...styles, last);
    }
    page.documentElement.lang = this.lang;
    page.body.replaceChildren(box.content);
    this.sizes?.disconnect();
    this.sizes = new ResizeObserver(() => this.size(page.body.getBoundingClientRect().height));
    this.sizes.observe(page.body);
  }

  /** The theme of the app, said the ways most sites listen to. */
  private dress(): void {
    const theme = isDark() ? 'dark' : 'light';
    const page = this.own?.shadowRoot?.querySelector<HTMLElement>('.page');
    if (page) {
      page.classList.toggle('dark', theme === 'dark');
      page.dataset.theme = theme;
    }
    if (!this.frame || !this.answer) return;
    if ('html' in this.answer) {
      const root = this.frame.contentDocument?.documentElement;
      if (!root) return;
      root.classList.toggle('dark', theme === 'dark');
      root.dataset.theme = theme;
      root.style.colorScheme = theme;
    } else if ('frame' in this.answer) {
      const address = URL.parse(this.answer.frame.replaceAll('{theme}', theme));
      // A page of the app's own would share its session.
      if (!address || address.origin === location.origin) return;
      this.frame.style.colorScheme = theme;
      if (this.answer.height) this.frame.style.height = `${this.answer.height}px`;
      if (this.frame.src !== address.href) this.frame.src = address.href;
    }
  }

  private size(height: number): void {
    const tall = Math.ceil(height);
    if (!this.frame || !tall) return;
    this.frame.style.height = `${tall}px`;
    this.dom.dataset.state = 'shown' satisfies PieceState;
    if (tall === this.tall) return;
    this.tall = tall;
    this.remember();
  }

  /** Once it has settled, so that not every letter on the way is kept. */
  private remember(): void {
    window.clearTimeout(this.settling);
    this.settling = window.setTimeout(() => {
      if (this.answer && this.tall) void keep(this.key, { answer: this.answer, tall: this.tall }).catch(() => {});
    }, 1_000);
  }

  /** Where in `source` the words under the pointer are written, if they are. */
  find(event: MouseEvent, source: string): number | null {
    const root = this.own?.shadowRoot;
    const page = this.frame?.dataset.kind === 'html' ? this.frame.contentDocument : null;
    let spot: { node: Node; offset: number } | null = null;
    if (root) {
      const at = document.caretPositionFromPoint?.(event.clientX, event.clientY, { shadowRoots: [root] });
      spot = at ? { node: at.offsetNode, offset: at.offset } : null;
    } else if (page) {
      const box = this.frame!.getBoundingClientRect();
      const range = page.caretRangeFromPoint?.(event.clientX - box.left, event.clientY - box.top);
      spot = range ? { node: range.startContainer, offset: range.startOffset } : null;
    }
    const words = spot?.node.nodeType === Node.TEXT_NODE ? spot.node.textContent! : '';
    if (!spot || !words.trim()) return null;
    // The same words may be there more than once.
    const walk = document.createTreeWalker(root?.querySelector('.page') ?? page!.body, NodeFilter.SHOW_TEXT);
    let at = -1;
    while (walk.nextNode()) {
      if (walk.currentNode !== spot.node && walk.currentNode.textContent !== words) continue;
      at = source.indexOf(words, at + 1);
      if (walk.currentNode === spot.node) break;
    }
    return at < 0 ? null : at + spot.offset;
  }

  destroy(): void {
    window.clearTimeout(this.typing);
    window.clearTimeout(this.settling);
    this.sizes?.disconnect();
    for (const stop of this.stop) stop();
  }
}
