// The browser's tab: what it is called, and the mark on it. The mark says what
// is going on while another tab is looked at.

/** `Drafts - My site`: where this is, and what it belongs to. Empty parts are left out. */
export const titleFrom = (...parts: (string | undefined)[]): string => parts.filter(Boolean).join(' - ');
/** What the page came with. A search engine that runs it should find the same title afterwards. */
const FIRST = document.title;
export function callTab(...parts: (string | undefined)[]): void { document.title = titleFrom(...parts) || FIRST; }

const system = matchMedia('(prefers-color-scheme: dark)');
export const ICON = 64;
/** The colours of styles.css, for what is drawn by hand. */
export const INK = {
  light: { mark: '#262523', calls: '#d9a21b', trouble: '#c4432f' },
  dark: { mark: '#eeeeec', calls: '#e3b64c', trouble: '#e8806d' },
};
/** A colour that was picked, light or dark enough for the tab, as `--accent` in styles.css. */
const OWN = {
  light: (colour: string) => `oklch(from ${colour} clamp(0.38, l, 0.55) c h)`,
  dark: (colour: string) => `oklch(from ${colour} clamp(0.72, l, 0.84) min(c, 0.13) h)`,
};
const opened = async (src: string): Promise<HTMLImageElement> => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};
/** A picture on a square, or the empty square. */
export const drawn = async (src: string | null, open = opened): Promise<CanvasRenderingContext2D> => {
  const pen = Object.assign(document.createElement('canvas'), { width: ICON, height: ICON }).getContext('2d', { willReadFrequently: true })!;
  if (!src) return pen;
  const image = await open(src);
  const { naturalWidth: w, naturalHeight: h } = image;
  const fit = ICON / Math.max(w, h, 1);
  pen.drawImage(image, (ICON - w * fit) / 2, (ICON - h * fit) / 2, w * fit, h * fit);
  return pen;
};
/** The icon stays open: it is drawn again when the net is gone, and could not be had then. */
let logoOpen: HTMLImageElement | null = null;
const openLogo = async (src: string): Promise<HTMLImageElement> => {
  if (logoOpen?.getAttribute('src') === src) return logoOpen;
  const image = await opened(src);
  return logoOpen = image;
};

/** What the tab has to say, the most pressing first. Nothing most of the time. */
export type Sign = 'trouble' | 'offline' | 'going' | 'calls';

interface Look {
  logo: string;
  logoInk: boolean;
  /** What the ring over an own icon is drawn in. Empty for ink. */
  accent?: string;
  /** Whether that ring is there at all. */
  badge?: boolean;
}
let look: Look = { logo: '', logoInk: false };
let sign: Sign | null = null;
let turn = 0;

/** Inkstone's own mark, on 32: the ring, and the well in it. The same as in public/icon.svg. */
const RING = 'M16 2a14 14 0 1 0 0 28 14 14 0 0 0 0-28Zm1.2 1.9a9.6 9.6 0 1 1 0 19.2 9.6 9.6 0 0 1 0-19.2Z';
const WHOLE = { x: 16, y: 16, r: 14 };
const WELL = { x: 17.2, y: 13.5, r: 6.8 };
/** Where a sign goes. Over the owner's own icon it is a small ring at rest, and has to be large enough to be seen as one. */
const SPOT = { x: 25, y: 25, r: 6, gap: 2.5 };
const BADGE = { x: 24, y: 24, r: 7.6, gap: 2 };

async function marked({ logo, logoInk, accent, badge }: Look, sign: Sign | null): Promise<string> {
  const theme = system.matches ? 'dark' : 'light';
  const ink = INK[theme];
  const pen = await drawn(logo || null, openLogo);
  const on = ICON / 32;
  type Round = { x: number; y: number; r: number };
  const disc = ({ x, y, r }: Round) => { pen.beginPath(); pen.arc(x * on, y * on, r * on, 0, 2 * Math.PI); pen.fill(); };
  const ring = ({ x, y, r }: Round) => {
    const size = (r / WHOLE.r) * on;
    pen.setTransform(size, 0, 0, size, x * on - WHOLE.x * size, y * on - WHOLE.y * size);
    pen.fill(new Path2D(RING), 'evenodd');
    pen.resetTransform();
  };
  pen.fillStyle = ink.mark;
  if (!logo) {
    ring(WHOLE);
    // Under way: ink in the well.
    if (sign === 'going') disc(WELL);
  } else if (logoInk) {
    pen.globalCompositeOperation = 'source-in';
    pen.fillRect(0, 0, ICON, ICON);
  }
  // The site has the same icon in its own tab: the ring tells this one from it, and a sign fills it.
  const ringed = Boolean(logo && badge);
  const at = ringed ? BADGE : SPOT;
  const fills = sign && sign !== 'offline' && (logo || sign !== 'going');
  if (ringed || fills) {
    pen.globalCompositeOperation = 'destination-out';
    disc({ ...at, r: at.r + at.gap });
    pen.globalCompositeOperation = 'source-over';
    pen.fillStyle = sign === 'trouble' ? ink.trouble : sign === 'calls' ? ink.calls : ink.mark;
    // A browser that cannot work the colour out keeps the ink.
    if (!fills && accent) pen.fillStyle = OWN[theme](accent);
    if (fills) disc(at); else ring(at);
  }
  if (sign === 'offline') {
    pen.globalCompositeOperation = 'destination-in';
    pen.globalAlpha = 0.4;
    pen.fillRect(0, 0, ICON, ICON);
  }
  return pen.canvas.toDataURL();
}

async function draw(): Promise<void> {
  const mine = turn += 1;
  const plain = look.logo || '/icon.svg';
  // As it is where that will do: a drawing keeps its edges at any size.
  const next = sign || (look.logo && (look.logoInk || look.badge)) ? await marked(look, sign).catch(() => plain) : plain;
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!icon || mine !== turn || icon.getAttribute('href') === next) return;
  icon.type = next === '/icon.svg' ? 'image/svg+xml' : '';
  icon.href = next;
}
// The tab goes by the system's theme, whatever is chosen here.
system.addEventListener('change', () => void draw());

export function markTab({ logo, logoInk, accent = '', badge = true }: Look): void { look = { logo, logoInk, accent, badge }; void draw(); }
export function signTab(next: Sign | null): void { if (next !== sign) { sign = next; void draw(); } }
