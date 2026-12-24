// What stands after the three marks that open a block of code: a language, and
// after it the name of the file and whatever else a site reads there. It is kept
// as it was written, and only read here.

/** Docusaurus, Astro and most others, Hugo with braces around it. */
const NAMED = /(^|[\s{,])(?:title|filename|file|name)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s,}"']+))/iu;
/** VitePress. */
const BRACKETED = /(^|\s)\[([^\]\n]+)\]/u;
/** Zenn and Qiita: `ts:src/a.ts`. */
const JOINED = /^([\w+#-]*):([^\s:{]*[./][^\s{]*)/u;
/** Words for no language at all. */
const NONE = /^(?:text|txt|plain|plaintext)$/iu;

export interface CodeInfo { language: string; name: string }

const firstOf = (said: string): string => said.match(/^[^\s{[=:]+(?=[\s{:]|$)/u)?.[0] ?? '';

export function codeInfo(given: unknown): CodeInfo {
  const said = String(given ?? '').trim();
  const joined = said.match(JOINED);
  const named = said.match(NAMED);
  const language = joined ? joined[1]! : firstOf(said) || (/[\s{[=]/u.test(said) ? '' : said);
  const name = named ? named[2] ?? named[3] ?? named[4] : joined?.[2] ?? said.match(BRACKETED)?.[2];
  return { language: NONE.test(language) ? '' : language, name: (name ?? '').trim() };
}

/** The same with another file name, or none. The rest stays as it is. */
export function withName(given: unknown, name: string): string | null {
  let said = String(given ?? '').trim();
  // A tick would end the line for whoever reads it.
  const clean = name.replace(/[`\s]+/gu, ' ').replace(/"/gu, "'").trim();
  const title = clean && `title="${clean}"`;
  if (NAMED.test(said)) said = said.replace(NAMED, (_match, before: string) => `${before}${title}`);
  else {
    said = said.replace(JOINED, '$1').replace(BRACKETED, '$1').trim();
    if (title) said = [firstOf(said) ? said : `text ${said}`.trim(), title].join(' ');
  }
  said = said.replace(/\{\s*\}/gu, '').replace(/\s+/gu, ' ').trim();
  return NONE.test(said) ? null : said || null;
}

/** The same in another language, or in none. */
export function withLanguage(given: unknown, language: string | null): string | null {
  const said = String(given ?? '').trim();
  const rest = said.slice(said.match(JOINED)?.[1]!.length ?? firstOf(said).length);
  return rest ? `${language ?? 'text'}${/^[\s{:]/u.test(rest) ? '' : ' '}${rest}` : language;
}
