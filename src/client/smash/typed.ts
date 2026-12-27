// What a hand did, read from what an input method holds before and after.

/** The letter that came to it, `fewer` when one was taken back, or null where nothing was typed. */
export function composed(was: string, now: string): string | null {
  if (now === was) return null;
  if (now.length < was.length && was.startsWith(now)) return 'fewer';
  // An apostrophe or a blank between two syllables is put there by the input method.
  const letter = [...now.replaceAll(/[\s'’]/gu, '')].at(-1);
  return letter ?? null;
}

/** What comes down at the end: the letters that were chosen. Those that were typed as they stand came down one by one already. */
export function landed(held: string, chosen: string): string[] {
  const bare = (text: string) => text.replaceAll(/[\s'’]/gu, '');
  return bare(held) === bare(chosen) && !/[^\p{ASCII}]/u.test(chosen) ? [] : [...chosen].filter((letter) => letter.trim());
}

/** The word that lets all of it loose, three times. */
export const asked = (typed: string): boolean => /(?:duang[\s,.!，。！～~]*){3}$/iu.test(typed);
/** Long enough to hold it. */
export const HELD = 40;
