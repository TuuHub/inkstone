// What a text refers to: BibTeX in, a line of a list and a mark in the text out.

export interface Work { key: string; type: string; fields: Record<string, string> }

const ACCENTS: Record<string, string> = { '`': '\u0300', "'": '\u0301', '^': '\u0302', '~': '\u0303', '"': '\u0308', '=': '\u0304', '.': '\u0307', u: '\u0306', v: '\u030C', H: '\u030B', c: '\u0327', k: '\u0328', r: '\u030A' };
const LETTERS: Record<string, string> = { ss: 'ß', o: 'ø', O: 'Ø', l: 'ł', L: 'Ł', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', aa: 'å', AA: 'Å', i: 'ı', j: 'ȷ' };

/** The words of a field as they are read. */
export const unTex = (text: string): string => text
  .replace(/\\([`'^~"=.]|[uvHckr](?![a-zA-Z]))\s*(?:\{\\?([a-zA-Z])\}|\\?([a-zA-Z]))/gu, (_, accent: string, braced?: string, bare?: string) => `${braced ?? bare}${ACCENTS[accent]}`)
  .replace(/\\(ss|oe|OE|ae|AE|aa|AA|[oOlLij])(?![a-zA-Z])\s*/gu, (_, name: string) => LETTERS[name]!)
  .replace(/\\(?:emph|textit|textbf|textsc|texttt|mathrm|url)\s*/gu, '')
  .replace(/\\([&%$#_{}])/gu, (_, sign: string) => (sign === '{' || sign === '}' ? '' : sign))
  .replace(/[{}]/gu, '').replace(/(?<!\\)~/gu, ' ').replace(/---/gu, '—').replace(/--/gu, '–').replace(/``|''/gu, '"')
  .replace(/\s+/gu, ' ').trim().normalize('NFC');

/** Every entry in some BibTeX. What is not one is passed over. */
export function readBibtex(source: string): Work[] {
  const works = new Map<string, Work>();
  const strings: Record<string, string> = { jan: 'January', feb: 'February', mar: 'March', apr: 'April', may: 'May', jun: 'June', jul: 'July', aug: 'August', sep: 'September', oct: 'October', nov: 'November', dec: 'December' };
  const start = /@([a-z]+)\s*[{(]\s*/giu;
  for (let match = start.exec(source); match; match = start.exec(source)) {
    const type = match[1]!.toLowerCase();
    if (type === 'comment' || type === 'preamble') continue;
    let at = start.lastIndex;
    let key = '';
    if (type !== 'string') {
      const [raw, name] = source.slice(at).match(/^([^\s,{}()"=]+)\s*,?/u) ?? [];
      if (!raw) continue;
      key = name!;
      at += raw.length;
    }
    const fields: Record<string, string> = {};
    for (;;) {
      const [raw, name] = source.slice(at).match(/^[\s,]*([a-z][\w-]*)\s*=\s*/iu) ?? [];
      if (!raw) break;
      at += raw.length;
      let value = '';
      for (;;) {
        const first = source[at];
        if (first === '{' || first === '"') {
          let depth = 0;
          let end = at + 1;
          for (; end < source.length; end += 1) {
            const letter = source[end];
            if (letter === '\\') end += 1;
            else if (first === '"' && letter === '"' && !depth) break;
            else if (letter === '{') depth += 1;
            else if (letter === '}') { if (first === '{' && !depth) break; depth -= 1; }
          }
          value += source.slice(at + 1, end);
          at = end + 1;
        } else {
          const word = source.slice(at).match(/^[^\s,{}#"]+/u)?.[0];
          if (!word) break;
          value += strings[word.toLowerCase()] ?? word;
          at += word.length;
        }
        const more = source.slice(at).match(/^\s*#\s*/u)?.[0];
        if (!more) break;
        at += more.length;
      }
      fields[name!.toLowerCase()] = value;
    }
    start.lastIndex = at;
    if (type === 'string') Object.assign(strings, Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, value])));
    else if (!works.has(key)) works.set(key, { key, type, fields: Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, name === 'url' || name === 'doi' ? value.replace(/\\([_%#&~])/gu, '$1').replace(/[{}]/gu, '').trim() : name === 'author' || name === 'editor' ? value.replace(/\s+/gu, ' ').trim() : unTex(value)])) });
  }
  return [...works.values()];
}
export const looksLikeBibtex = (text: string): boolean => /^\s*(?:%[^\n]*\n\s*)*@(?:article|book|booklet|conference|dataset|inbook|incollection|inproceedings|manual|mastersthesis|misc|online|patent|phdthesis|proceedings|report|software|techreport|thesis|unpublished)\s*\{\s*[^\s,{}]+\s*,/iu.test(text);

/** One entry, to be read again. */
export const asBibtex = ({ type, key, fields }: Work): string => `@${type}{${key},\n${Object.entries(fields).map(([name, value]) => `  ${name} = {${value}}`).join(',\n')}\n}`;

/** Where a work can be asked for: by its DOI, or at an address, or both. Null when the words are only words. */
export function placeOf(text: string): { doi: string; url: string } | null {
  const given = text.trim();
  if (!given || /\s/u.test(given)) return null;
  const url = /^https?:\/\/[^/]+\.[^/]+/iu.test(given) && URL.canParse(given) ? given : '';
  let open = url;
  try { open = decodeURIComponent(url); } catch { /* A sign of its own. */ }
  const paper = given.match(/^(?:arxiv:\s*)?(\d{4}\.\d{4,5})(?:v\d+)?$/iu)?.[1] ?? given.match(/^arxiv:([a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?$/iu)?.[1]
    ?? open.match(/^https?:\/\/(?:[a-z]+\.)?arxiv\.org\/(?:abs|pdf|html|bibtex)\/((?:[a-z-]+(?:\.[a-z]{2})?\/)?[\d.]+\d)/iu)?.[1];
  if (paper) return { doi: `10.48550/arXiv.${paper}`, url };
  const found = url ? open.match(/[/=](10\.\d{4,9}\/[^\s"?#&]+)/u)?.[1]?.replace(/v\d+(?:\.full)?(?:\.pdf|-text)?$/u, '') : given.match(/^(?:doi:)?(10\.\d{4,9}\/[^\s"]+)$/iu)?.[1];
  const doi = found?.replace(/[.,;/]+$/u, '') ?? '';
  return doi || url ? { doi, url } : null;
}

/** A name for an entry: `gunn1949`. The same work gets the same one. */
export function keyFor(fields: Work['fields']): string {
  const [first] = namesIn(fields.author ?? fields.editor);
  const plain = (words: string) => words.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return `${plain(first?.family ?? '').slice(0, 24) || [...plain(fields.title ?? '')].slice(0, 8).join('') || 'work'}${fields.year ?? ''}`;
}

/** A list and one more: a letter tells two of one name apart. */
export function withWork(source: string, bibtex: string): string {
  const taken = new Set(readBibtex(source).map(({ key }) => key));
  const [work] = readBibtex(bibtex);
  if (!work) return source;
  let { key } = work;
  for (let letter = 97; taken.has(key); letter += 1) key = `${work.key}${String.fromCharCode(letter)}`;
  return [source.trim(), asBibtex({ ...work, key })].filter(Boolean).join('\n\n');
}

interface Name { given: string; family: string }
/** `and` between them, unless it is inside braces. */
function namesIn(text = ''): (Name | null)[] {
  const parts: string[] = [''];
  let depth = 0;
  for (const word of text.split(/(\s+)/u)) {
    if (!depth && word.toLowerCase() === 'and') { parts.push(''); continue; }
    depth += (word.match(/\{/gu)?.length ?? 0) - (word.match(/\}/gu)?.length ?? 0);
    parts[parts.length - 1] += word;
  }
  return parts.map((part) => part.trim()).filter(Boolean).map((part) => {
    if (/^others$/iu.test(part)) return null;
    // Of one piece: an institution, or a name written without a space.
    if (/^\{[\s\S]*\}$/u.test(part)) return { given: '', family: unTex(part) };
    const [family, ...given] = part.split(',').map(unTex);
    if (given.length) return { family: family!, given: given.at(-1)! };
    const words = unTex(part).split(' ');
    const last = Math.max(0, words.findIndex((word, index) => index > 0 && index < words.length - 1 && /^(?:van|von|de|der|den|la|le|di|da|dos)$/u.test(word)));
    return last ? { given: words.slice(0, last).join(' '), family: words.slice(last).join(' ') } : { given: words.slice(0, -1).join(' '), family: words.at(-1)! };
  });
}
const isLatin = (text: string) => /\p{Script=Latin}|\p{Script=Cyrillic}|\p{Script=Greek}/u.test(text);
const initials = (given: string) => given.split(/[\s.]+/u).filter(Boolean).map((name) => name.split('-').map((part) => `${[...part][0]!.toUpperCase()}.`).join('-')).join(' ');
const whole = ({ given, family }: Name) => (!given ? family : isLatin(family) ? `${initials(given)} ${family}` : `${family}${given}`);

const SEVERAL = 'et al.';
const MOST = 8;
function authors(work: Work): string {
  const names = namesIn(work.fields.author ?? work.fields.editor);
  const known = names.filter((name) => name !== null).map(whole);
  if (!known.length) return '';
  if (known.length > MOST || names.includes(null)) return `${known.slice(0, known.length > MOST ? 3 : MOST).join(', ')}, ${SEVERAL}`;
  if (known.length < 3) return known.join(isLatin(known.join('')) ? ' and ' : ', ');
  return isLatin(known.join('')) ? `${known.slice(0, -1).join(', ')}, and ${known.at(-1)!}` : known.join(', ');
}
export const yearOf = ({ fields }: Work): string => fields.year ?? fields.date?.slice(0, 4) ?? '';
/** Who wrote it, short enough to stand in a line. */
export function shortly(work: Work): string {
  const names = namesIn(work.fields.author ?? work.fields.editor);
  const [first, second] = names;
  if (!first) return work.fields.title ?? work.key;
  const and = isLatin(first.family);
  const name = (one: Name) => (isLatin(one.family) ? one.family : whole(one));
  if (names.length === 1) return name(first);
  return names.length === 2 && second ? `${name(first)}${and ? ' & ' : '、'}${name(second)}` : and ? `${name(first)} ${SEVERAL}` : `${name(first)} 等`;
}
export const linkOf = ({ fields: { doi, url, eprint, journal } }: Work): string => {
  const found = doi ? `https://doi.org/${doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//u, '')}` : url ?? (eprint ? `https://arxiv.org/abs/${eprint}` : '');
  const paper = found ? '' : journal?.match(/arXiv:\s*(\d{4}\.\d{4,5})/iu)?.[1];
  const address = paper ? `https://arxiv.org/abs/${paper}` : found;
  return /^https?:\/\/\S+$/iu.test(address) ? address : '';
};

export interface Line { before: string; title: string; href: string; venue: string; after: string }
/** One line of the list, in the parts that look different. */
export function lineOf(work: Work): Line {
  const { title = '', journal, booktitle, publisher, school, institution, howpublished, eprint, volume, number, pages } = work.fields;
  const by = authors(work);
  const venue = journal ?? booktitle ?? publisher ?? school ?? institution ?? (eprint ? `arXiv:${eprint}` : howpublished && !/^https?:/u.test(howpublished) ? howpublished : '');
  const place = volume ? ` ${volume}${number ? `(${number})` : ''}` : '';
  const said = [`${place}${pages ? `${place ? ':' : ', '}${pages}` : ''}`, yearOf(work) && `${venue || place ? ', ' : ''}${yearOf(work)}`].join('');
  return { before: by ? `${by}${by.endsWith('.') ? '' : '.'} ` : '', title: title || work.key, href: linkOf(work), venue, after: said };
}
