// What the owner chose for how it looks: a colour, a face to write in, a mark.
// styles.css does the rest from the few things set here on the root.

import * as React from 'react';

import type { Font, SettingsFields } from '../shared/model.ts';
import { t } from '../shared/words.ts';

/** Faces that come as files are only fetched by those who write in them. */
const FACES: Record<Font, { load: () => Promise<unknown>; first: string } | null> = {
  sans: null,
  serif: { load: () => import('./fonts/font-serif.css'), first: '16px "Source Serif 4 Variable"' },
  kai: { load: () => import('./fonts/font-kai.css'), first: '16px "LXGW WenKai"' },
  mono: null,
};
export const FONT_NAMES: [Font, string][] = [['sans', t('Sans')], ['serif', t('Serif')], ['kai', t('Kai')], ['mono', t('Mono')]];
const PATIENCE_MS = 600;

export const loadFace = async (font: Font): Promise<void> => {
  await FACES[font]?.load();
};

const root = document.documentElement;
let wanted: Font = 'sans';

/** Changes the face once its letters are here, so a text changes once and not twice. */
export async function writeIn(font: Font): Promise<void> {
  wanted = font;
  const face = FACES[font];
  if (face) {
    const letters = face.load().then(() => document.fonts.load(face.first)).catch(() => undefined);
    await Promise.race([letters, new Promise((resolve) => { window.setTimeout(resolve, PATIENCE_MS); })]);
  }
  if (wanted === font) root.dataset.font = font;
}

const ICON = 64;
const drawn = async (src: string): Promise<CanvasRenderingContext2D> => {
  const image = new Image();
  image.src = src;
  await image.decode();
  const { naturalWidth: w, naturalHeight: h } = image;
  const pen = Object.assign(document.createElement('canvas'), { width: ICON, height: ICON }).getContext('2d', { willReadFrequently: true })!;
  const fit = ICON / Math.max(w, h, 1);
  pen.drawImage(image, (ICON - w * fit) / 2, (ICON - h * fit) / 2, w * fit, h * fit);
  return pen;
};

/** Whether a picture is one shade of grey on nothing. Left as it is, it would be gone in one of the themes. */
export async function isInk(file: File): Promise<boolean> {
  const src = URL.createObjectURL(file);
  try {
    const { data } = (await drawn(src)).getImageData(0, 0, ICON, ICON);
    const solid: number[] = [];
    let clear = 0;
    for (let at = 0; at < data.length; at += 4) {
      const [r, g, b, a] = [data[at]!, data[at + 1]!, data[at + 2]!, data[at + 3]!];
      if (a < 16) clear += 1;
      if (a < 200) continue;
      if (Math.max(r, g, b) - Math.min(r, g, b) > 24) return false;
      solid.push((r + g + b) / 3);
    }
    const mean = solid.reduce((sum, shade) => sum + shade, 0) / solid.length;
    return clear > ICON * ICON * 0.1 && solid.filter((shade) => Math.abs(shade - mean) < 40).length > solid.length * 0.97;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(src);
  }
}

const system = matchMedia('(prefers-color-scheme: dark)');

export function useLook({ accent, font, logo, logoInk }: SettingsFields): void {
  React.useLayoutEffect(() => {
    if (accent) root.style.setProperty('--own', accent);
    root.toggleAttribute('data-own', Boolean(accent));
  }, [accent]);
  React.useEffect(() => void writeIn(font), [font]);
  React.useEffect(() => {
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')!;
    icon.type = logo ? '' : 'image/svg+xml';
    icon.href = logo || '/icon.svg';
    if (!logo || !logoInk) return undefined;
    // The tab goes by the system's theme, whatever is chosen here.
    let over = false;
    const tint = () => void drawn(logo).then((pen) => {
      if (over) return;
      pen.globalCompositeOperation = 'source-in';
      pen.fillStyle = system.matches ? '#eeeeec' : '#262523';
      pen.fillRect(0, 0, ICON, ICON);
      icon.href = pen.canvas.toDataURL();
    }).catch(() => undefined);
    tint();
    system.addEventListener('change', tint);
    return () => { over = true; system.removeEventListener('change', tint); };
  }, [logo, logoInk]);
}
