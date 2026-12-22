// What a site can say about its look once, for every block there is or will be:
// custom properties, set anywhere above the text. A block names one, and what
// is here stands in where the site says nothing: the colours, letters and
// measures of the text around it, light or dark.

const mix = (percent: number) => `color-mix(in srgb,currentColor ${percent}%,transparent)`;

export const THEME: Record<string, string> = {
  /** What stands out: the own side of a chat, a mark, a link. */
  '--ink-accent': 'currentColor',
  /** Words on that. */
  '--ink-on-accent': 'oklch(from var(--ink-accent) clamp(0,(.62 - l)*1000,1) 0 0)',
  /** Behind a card. */
  '--ink-fill': mix(5),
  /** Around a card, and between things in it. */
  '--ink-line': mix(14),
  /** Quieter words. */
  '--ink-soft': mix(65),
  '--ink-radius': '12px',
  '--ink-font': 'inherit',
  /** For verse. */
  '--ink-serif': "'Songti SC','Noto Serif CJK SC','Source Han Serif SC',STSong,Georgia,serif",
  /** The room above and below. */
  '--ink-space': '1.75em',
};

/** Styles in which each of these has its stand-in with it, so that they need nothing from the page. */
export const themed = (css: string): string => css.replace(/var\(\s*(--ink-[a-z-]+)\s*\)/gu, (whole, name: string) => (Object.hasOwn(THEME, name) ? `var(${name},${themed(THEME[name]!)})` : whole));
