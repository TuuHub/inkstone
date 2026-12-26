// A picture on its way. A few dozen points of it stand in its place, soft, and
// it comes out of them once it is there. One that nobody has seen before has
// no such points yet: the browser that gets it first makes them for the rest.

import * as React from 'react';

import { atWidth, isUnsplash } from '#core/shared/pictures.ts';
import { api } from '../api.ts';
import { isPassing } from '../pass.ts';

const OWN = /\/media\/([a-f\d]{32}\.(?:webp|png|jpg|gif|avif))(?:\?w=\d+)?$/u;
const POINTS = 24;

/** Big enough for a list, also where a point is two dots. Our own server makes one of what lies on it, and others do where they can. */
export const inSmall = (src: string): string => (src.startsWith(`${window.location.origin}/media/`) && /\/[a-f\d]{32}\.(?:webp|png|jpg)$/u.test(src) ? `${src}?w=480` : atWidth(src, 480));

/** By the picture's own name. Null: there is none yet. */
const points = new Map<string, Promise<string | null>>();
const known = new Map<string, string>();
/** Seen since the app was opened. The browser still has them, though Safari needs a moment to say so. */
const met = new Set<string>();

/** How wide each one is for its height, as far as this browser has seen it in any size. */
const shapes = new Map<string, number>();
const shapeName = (src: string): string => OWN.exec(src)?.[1] ?? atWidth(src, 1);
export const shapeOf = (src: string): number | null => shapes.get(shapeName(src)) ?? null;
function noteShape(src: string, { naturalWidth: w, naturalHeight: h }: HTMLImageElement): number | null {
  if (!w || !h) return null;
  // A smaller one is a point off at most, so the first that is known stays: nothing moves for it.
  if (!shapes.has(shapeName(src))) shapes.set(shapeName(src), w / h);
  return shapeOf(src);
}
/** Known once the first of its bytes are here, long before all of it is. Null when it won't open. `src`: as it will be shown, so that it comes once. */
export function shapeKnown(src: string): Promise<number | null> {
  const known = shapeOf(src);
  if (known) return Promise.resolve(known);
  const image = new Image();
  image.referrerPolicy = 'no-referrer';
  image.src = src;
  return new Promise((done) => {
    const look = () => {
      const shape = noteShape(src, image);
      if (shape || image.complete) done(shape);
      else window.setTimeout(look, 16);
    };
    look();
  });
}

function pointsOf(name: string, src: string): Promise<string | null> {
  let asked = points.get(name);
  if (!asked) {
    asked = fetch(`${new URL(src, window.location.href).pathname}/preview`).then(async (answer) => {
      if (answer.status === 204) return null;
      if (!answer.ok) throw new Error(String(answer.status));
      const url = URL.createObjectURL(await answer.blob());
      known.set(name, url);
      return url;
    });
    // Not heard is not the same as none.
    asked.catch(() => points.delete(name));
    points.set(name, asked);
  }
  return asked;
}

/** For whoever asks next. Whoever may not write here only fails to. */
function leave(name: string, image: HTMLImageElement): void {
  const { naturalWidth: w, naturalHeight: h } = image;
  const scale = POINTS / Math.max(w, h);
  if (!(scale < 0.5)) return;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  try {
    canvas.toBlob((small) => { if (small) { points.set(name, Promise.resolve(null)); void api.keepPreview(name, small).catch(() => undefined); } }, 'image/webp', 0.7);
  } catch { /* It lies elsewhere now, and that place does not let its pictures be read. */ }
}

export function Img({ src, className = '', style, onLoad, ...rest }: React.ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const image = React.useRef<HTMLImageElement>(null);
  const name = OWN.exec(src)?.[1];
  /** What stands in for it: a small one, or an even ground while there is none. */
  const [small, setSmall] = React.useState<string | null>(null);
  const [state, setState] = React.useState<'coming' | 'arriving' | 'back' | null>(null);
  React.useLayoutEffect(() => {
    const element = image.current!;
    // What the browser still has is simply there.
    if (element.complete && element.naturalWidth) { setState(null); return; }
    setState(met.has(src) ? 'back' : 'coming');
    setSmall(name ? known.get(name) ?? null : isUnsplash(src) ? atWidth(src, POINTS * 2) : null);
    if (!name) return;
    let gone = false;
    pointsOf(name, src).then((url) => { if (!gone && url) setSmall(url); }, () => undefined);
    return () => { gone = true; };
  }, [src, name]);
  return (
    <img
      {...rest}
      ref={image}
      src={src}
      className={`${className} img`}
      data-state={state ?? undefined}
      data-points={(state && small) ? '' : undefined}
      style={state && small ? { ...style, backgroundImage: `url("${small}")` } : style}
      onLoad={(event) => {
        const { currentTarget } = event;
        met.add(src);
        noteShape(src, currentTarget);
        // While pages pass, Safari leaves out pictures of a page on which something gets sharp.
        setState((now) => (now === 'coming' && !isPassing() ? 'arriving' : null));
        if (name) void pointsOf(name, src).then((url) => { if (url === null) leave(name, currentTarget); }, () => undefined);
        onLoad?.(event);
      }}
      onAnimationEnd={() => setState(null)}
    />
  );
}
