// The letters for the titles at the door: only those that are in them, see src/parts/titles.ts.

let asked: Promise<void> | null = null;

export const titles = {
  /** Whether they are here. */
  drawn: false,
  load: () => (asked ??= import('./fonts/font-title.css')
    .then(() => Promise.all([...document.fonts].filter(({ family }) => family.includes('Title Serif')).map((face) => face.load())))
    .then(() => { titles.drawn = true; })),
};
