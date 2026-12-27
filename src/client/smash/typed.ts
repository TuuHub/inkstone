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

/** How many times in a row the word stands at the end, which was just finished. Three of them let all of it loose. */
export function duangs(typed: string): number {
  if (!/duang$/iu.test(typed)) return 0;
  return /(?:duang[\s,.!，。！～~…]*)+$/iu.exec(typed)?.[0].match(/duang/giu)?.length ?? 0;
}
/** Long enough to hold them. */
export const HELD = 40;
