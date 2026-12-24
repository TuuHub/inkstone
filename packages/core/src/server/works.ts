// A work by its DOI, its number at arXiv or its address, as BibTeX. Whoever
// gives out DOIs says what is behind them; any other page says it in its head.

import { asBibtex, keyFor, placeOf, readBibtex, type Work } from '../../../text/src/works.ts';
import { begin, fetchOut, lettersOf, plain, readFace } from './face.ts';

const TIMEOUT = 12_000;
const WAIT = 1500;
/** A page of a publisher is long before its head ends. */
const LIMIT = 2 * 1024 * 1024;
/** What a list can use. An abstract or a licence is not for it. */
const KEPT = ['author', 'editor', 'title', 'journal', 'booktitle', 'volume', 'number', 'pages', 'year', 'publisher', 'school', 'institution', 'howpublished', 'doi', 'url'];
const isDoi = (text: string) => /^10\.\d{4,9}\/\S+$/u.test(text);
/** Titles come with the marks of a page in them. */
const words = (text: string, most = 500) => plain(text.replace(/<\/?[a-z][^<>]*>/giu, ''), most);

function tidy({ type, fields }: Work): Work {
  const kept = Object.fromEntries(KEPT.flatMap((name) => {
    const value = name === 'doi' || name === 'url' ? fields[name]?.trim() : words(fields[name] ?? '', name === 'author' || name === 'editor' ? 5000 : 500);
    return value ? [[name, value]] : [];
  }));
  if (kept.doi) { kept.doi = kept.doi.toLowerCase(); delete kept.url; }
  // At arXiv the publisher is where it is, and the name of a page is where the date is from.
  const paper = kept.doi?.match(/^10\.48550\/arxiv\.(.+)$/u)?.[1];
  if (paper) { delete kept.publisher; kept.eprint = paper; }
  return { type, key: keyFor(kept), fields: kept };
}

/** What a page says of the work it is about, in the tags that scholars' search engines read. */
async function fromPage(html: string, address: string): Promise<Work | null> {
  const said = new Map<string, string[]>();
  await new HTMLRewriter().on('meta', { element(meta) {
    const name = (meta.getAttribute('name') ?? meta.getAttribute('property') ?? '').toLowerCase();
    const content = words(meta.getAttribute('content') ?? '');
    if (name && content) said.set(name, [...said.get(name) ?? [], content]);
  } }).transform(new Response(html, { headers: { 'Content-Type': 'text/html;charset=utf-8' } })).text();
  const one = (...names: string[]) => names.map((name) => said.get(name)?.[0]).find(Boolean) ?? '';
  const face = await readFace(html, address);
  const title = one('citation_title', 'dc.title') || face.title;
  if (!title) return null;
  const authors = said.get('citation_author') ?? said.get('citation_authors')?.[0]?.split(/\s*;\s*/u) ?? said.get('dc.creator') ?? (face.author ? [face.author] : []);
  const [journal, booktitle, first, last] = [one('citation_journal_title'), one('citation_conference_title', 'citation_inbook_title'), one('citation_firstpage'), one('citation_lastpage')];
  const doi = one('citation_doi', 'dc.identifier').replace(/^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)/iu, '');
  const scholarly = said.has('citation_title');
  return {
    key: '', type: journal ? 'article' : booktitle ? 'inproceedings' : 'misc',
    fields: {
      title, author: authors.join(' and '), journal, booktitle,
      volume: one('citation_volume'), number: one('citation_issue'), pages: first && last && last !== first ? `${first}–${last}` : first,
      year: one('citation_publication_date', 'citation_date', 'citation_online_date', 'citation_year', 'article:published_time', 'datepublished', 'dc.date', 'date').match(/\b(?:1[5-9]|20)\d\d\b/u)?.[0] ?? '',
      publisher: one('citation_publisher'), institution: one('citation_technical_report_institution', 'citation_dissertation_institution'),
      howpublished: scholarly ? '' : face.site || new URL(address).hostname.replace(/^www\./u, ''),
      doi: isDoi(doi) ? doi : '', url: address,
    },
  };
}

export interface FoundWork { key: string; bibtex: string }

/** Null when there is nothing to be had. */
export async function workAt(given: string, get: typeof fetchOut = fetchOut): Promise<FoundWork | null> {
  const place = placeOf(given);
  if (!place) return null;
  const signal = AbortSignal.timeout(TIMEOUT);
  const ask = async (address: string, again = true): Promise<Work | null> => {
    const found = await get(address, signal, { Accept: 'application/x-bibtex, text/html;q=0.5', 'Accept-Language': 'en,zh;q=0.9' }).catch(() => null);
    // Several asked for at once are too fast for Crossref.
    if (again && found?.response.status === 429) { await found.response.body?.cancel(); await new Promise((then) => { setTimeout(then, WAIT); }); return ask(address, false); }
    if (!found?.response.ok) { await found?.response.body?.cancel(); return null; }
    const type = found.response.headers.get('content-type') ?? '';
    if (!/bibtex|html|text\/plain/iu.test(type)) { await found.response.body?.cancel(); return null; }
    const text = lettersOf(await begin(found.response, LIMIT), /charset/iu.test(type) || /html/iu.test(type) ? type : `${type};charset=utf-8`);
    return readBibtex(/html/iu.test(type) ? '' : text)[0] ?? (/html/iu.test(type) ? fromPage(text, found.at) : null);
  };
  const byDoi = (doi: string) => ask(`https://doi.org/${encodeURIComponent(doi).replaceAll('%2F', '/')}`);
  try {
    let work = place.doi ? await byDoi(place.doi) : null;
    if (!work && place.url) {
      work = await ask(place.url);
      // Whoever gave the number out knows more than the page.
      if (work?.fields.doi && work.fields.doi !== place.doi) work = await byDoi(work.fields.doi) ?? work;
    }
    const whole = work && tidy(work);
    return whole?.fields.title ? { key: whole.key, bibtex: asBibtex(whole) } : null;
  } catch (error) {
    console.error('work', given, error);
    return null;
  }
}
