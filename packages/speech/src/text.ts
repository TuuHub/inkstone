// What of a text is said, and how long that takes.

/** What can be asked for in the middle of a line, in brackets and in any tongue here. */
export const CUES = { pause: ['停顿', 'pause'], whisper: ['轻声', 'whisper'], sigh: ['叹气', 'sigh'], laugh: ['笑声', 'laugh'] } as const;
export type Cue = keyof typeof CUES;
const CUE = new RegExp(`\\[(${Object.values(CUES).flat().join('|')})\\]`, 'giu');
/** `put`: what a maker wants in its place. */
export const withCues = (said: string, put: (cue: Cue) => string): string =>
  said.replace(CUE, (_, name: string) => put((Object.keys(CUES) as Cue[]).find((cue) => (CUES[cue] as readonly string[]).includes(name.toLowerCase()))!))
    .replace(/[^\S\n]{2,}/gu, ' ').trim();

/** With what is said in place of what is written. Of a word in letters the whole, and not where it is part of another. */
export function pronounced(said: string, says: readonly (readonly [string, string])[]): string {
  const wanted = says.filter(([word]) => word.trim()).sort(([a], [b]) => b.length - a.length);
  if (!wanted.length) return said;
  const quote = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const edge = (letter: string, look: string) => (/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}]/u.test(letter) ? look : '');
  const LETTERS = '[\\p{Script=Latin}\\p{Script=Cyrillic}\\p{Script=Greek}\\p{N}]';
  const all = new RegExp(wanted.map(([word]) => `${edge(word[0]!, `(?<!${LETTERS})`)}${quote(word)}${edge(word.at(-1)!, `(?!${LETTERS})`)}`).join('|'), 'gu');
  const spoken = new Map(wanted);
  return said.replace(all, (word) => spoken.get(word) ?? word);
}

/** Longer than this a voice begins to wander. */
const LONG = 1200;

/** At the ends of sentences, into pieces no longer than a voice holds. */
export function splitText(said: string, most = LONG): string[] {
  if (said.length <= most) return [said];
  const out: string[] = [];
  let now = '';
  for (const sentence of said.match(/[^。！？!?.\n]*(?:[。！？!?.]+["'”’」』)）]*\s*|\n|$)/gu) ?? []) {
    if (now && now.length + sentence.length > most) { out.push(now.trim()); now = ''; }
    now += sentence;
  }
  return [...out, now.trim()].filter(Boolean);
}

/** About how many seconds it takes to say. */
export function secondsOf(said: string): number {
  const letters = said.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length ?? 0;
  const words = said.match(/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}'’]+/gu)?.length ?? 0;
  const rests = said.match(/[。！？!?.\n；;：:]+/gu)?.length ?? 0;
  return Math.max(0.6, letters * 0.22 + words * 0.36 + rests * 0.3);
}
