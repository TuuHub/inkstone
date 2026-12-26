// What the owner chose for how it looks: a colour, a face to write in, a mark.
// styles.css does the rest from the few things set here on the root.

import * as React from 'react';

import { isLatin, type Font, type SettingsFields } from '#core/shared/model.ts';
import { MEASURES, textSize, type Prefs } from '#core/shared/prefs.ts';
import { t } from '#core/shared/words.ts';
import { KIND } from './screen.ts';
import { drawn, ICON, markTab } from './tab.ts';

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

/** Tells styles.css how long a line may be, by the letters of the text that is open. */
export function useMeasure(lang: string): void {
  const latin = isLatin(lang);
  React.useLayoutEffect(() => {
    root.toggleAttribute('data-latin', latin);
    return () => root.removeAttribute('data-latin');
  }, [latin]);
}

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

/** As the library has it, and over that as whoever is here likes it. */
export function useLook(settings: SettingsFields, prefs: Prefs): void {
  const { logo, logoInk } = settings;
  const accent = prefs.accent ?? settings.accent;
  const font = prefs.font ?? settings.font;
  React.useLayoutEffect(() => {
    if (accent) root.style.setProperty('--own', accent);
    root.toggleAttribute('data-own', Boolean(accent));
  }, [accent]);
  React.useLayoutEffect(() => {
    const { leading, width, spaced } = prefs;
    for (const [name, value] of Object.entries({ '--text': `${textSize(prefs, KIND)}px`, '--leading': leading, '--measure': MEASURES[width], '--between': spaced ? 'normal' : 'no-autospace' })) root.style.setProperty(name, String(value));
    root.toggleAttribute('data-indent', prefs.indent);
    root.dataset.focus = prefs.focus;
  }, [prefs]);
  React.useEffect(() => void writeIn(font), [font]);
  const { badge } = prefs;
  React.useEffect(() => markTab({ logo, logoInk, accent, badge }), [logo, logoInk, accent, badge]);
}
