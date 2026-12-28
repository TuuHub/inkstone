// What a preview is called in its address: the title of the pull request, in the letters an address has.
// Whoever opens a pull request writes the title, and it ends up in what Traefik reads: nothing but
// a-z, 0-9 and single hyphens comes out of here.

/** So that a title of any length can still be read in the address bar. */
const LONGEST = 40;

const lettersOf = (text: string): string => text.normalize('NFKD').replaceAll(/[\p{M}'’]/gu, '').toLowerCase().replaceAll(/[^a-z0-9]+/gu, '-').replaceAll(/^-|-$/gu, '');

function short(words: string): string {
  if (words.length <= LONGEST) return words;
  const cut = words.lastIndexOf('-', LONGEST);
  return words.slice(0, cut > 0 ? cut : LONGEST);
}

export interface Named { pr: number; title: string; /** Where it comes from. */ branch: string }

/** `taken` are those of the others. */
export function placeFor({ pr, title, branch }: Named, taken: ReadonlySet<string>): string {
  // A title in Chinese has no such letters. The branch has.
  const place = short(lettersOf(title)) || short(lettersOf(branch.split('/').at(-1)!)) || String(pr);
  for (let nth = 1; ; nth++) {
    const one = nth === 1 ? place : `${place}-${nth}`;
    if (!taken.has(one)) return one;
  }
}
