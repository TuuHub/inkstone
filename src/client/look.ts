// What the owner chose for how it looks: a colour, a face to write in, a mark.
// styles.css does the rest from the few things set here on the root.

import * as React from 'react';

import type { Font, SettingsFields } from '../shared/model.ts';

/** Faces that come as files are only fetched by those who write in them. */
const FACES: Record<Font, { load: () => Promise<unknown>; first: string } | null> = {
  sans: null,
  serif: { load: () => import('./fonts/font-serif.css'), first: '16px "Source Serif 4 Variable"' },
  kai: { load: () => import('./fonts/font-kai.css'), first: '16px "LXGW WenKai"' },
  mono: null,
};
export const FONT_NAMES: [Font, string][] = [['sans', '黑体'], ['serif', '宋体'], ['kai', '楷体'], ['mono', '等宽']];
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

export function useLook({ accent, font, logo }: SettingsFields): void {
  React.useLayoutEffect(() => {
    if (accent) root.style.setProperty('--own', accent);
    root.toggleAttribute('data-own', Boolean(accent));
  }, [accent]);
  React.useEffect(() => void writeIn(font), [font]);
  React.useEffect(() => {
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')!;
    icon.type = logo ? '' : 'image/svg+xml';
    icon.href = logo || '/icon.svg';
  }, [logo]);
}
