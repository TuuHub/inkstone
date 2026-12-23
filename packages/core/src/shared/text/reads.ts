// Which language a text is in, by the letters it is written with. That is enough
// to tell Chinese from English, and not enough to tell English from French, about
// which it says nothing.

/** Whole words are counted where there are gaps between them. Elsewhere two signs are about one. */
const COUNTED: [script: string, sign: RegExp, each: number][] = [
  ['Han', /\p{Script=Han}/gu, 0.5], ['Kana', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu, 0.5], ['Thai', /\p{Script=Thai}/gu, 0.2],
  ...['Latin', 'Hangul', 'Cyrillic', 'Greek', 'Arabic', 'Hebrew', 'Devanagari'].map((script): [string, RegExp, number] => [script, new RegExp(`[\\p{Script=${script}}\\p{M}'’-]*\\p{Script=${script}}`, 'gu'), 1]),
];
/** What a language goes by, as `Intl` has it, in the names above. */
const SCRIPTS: Record<string, string> = { Hans: 'Han', Hant: 'Han', Jpan: 'Kana', Kore: 'Hangul', Latn: 'Latin', Cyrl: 'Cyrillic', Grek: 'Greek', Arab: 'Arabic', Hebr: 'Hebrew', Deva: 'Devanagari', Thai: 'Thai' };
/** Written in more than one way, whatever `Intl` takes to be the usual one. */
const EITHER = /^(?:az|bs|kk|ks|ku|ky|mn|ms|pa|sd|sr|tg|tk|ug|uz)$/u;
/** With fewer words than this, or less of a majority, it may be a name or a quote. */
const [ENOUGH, MOST] = [6, 0.75];
/** So much of a text tells as well as all of it. */
const LOOKED_AT = 4000;

const scriptOf = (lang: string): string | null => {
  try {
    const said = new Intl.Locale(lang);
    return !said.script && EITHER.test(said.language) ? null : SCRIPTS[said.maximize().script ?? ''] ?? null;
  } catch { return null; }
};

/** What most of a text is written in, or null when that is not plain. */
function scriptIn(whole: string): string | null {
  const text = whole.slice(0, LOOKED_AT);
  const counts = new Map(COUNTED.map(([script, sign, each]) => [script, (text.match(sign)?.length ?? 0) * each]));
  // Japanese is written with both, and a little of its own says that it is.
  const [han, kana] = [counts.get('Han')!, counts.get('Kana')!];
  if (kana > (han + kana) * 0.1) { counts.set('Kana', han + kana); counts.set('Han', 0); }
  const all = [...counts.values()].reduce((sum, n) => sum + n, 0);
  const [script, most] = [...counts].sort(([, a], [, b]) => b - a)[0]!;
  return all >= ENOUGH && most >= all * MOST ? script : null;
}

/** Which of these a text is in, or null where the letters do not tell. */
export function readsLike(langs: readonly string[], text: string): string | null {
  const script = scriptIn(text);
  const fit = script === null ? [] : [...new Set(langs)].filter((lang) => { const own = scriptOf(lang); return own === null || own === script; });
  return fit.length === 1 && scriptOf(fit[0]!) !== null ? fit[0]! : null;
}
