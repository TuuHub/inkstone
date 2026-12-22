// A work to cite, found by its DOI, its number at arXiv or its address.

import { expect, test } from 'bun:test';

import { workAt } from '../src/server/works.ts';
import { keyFor, placeOf, readBibtex, withWork } from '../src/shared/text/works.ts';

const at = (pages: Record<string, [type: string, text: string, end?: string]>) => {
  const asked: string[] = [];
  const get = (address: string) => {
    asked.push(address);
    const page = pages[address];
    return Promise.resolve(page ? { response: new Response(page[1], { headers: { 'content-type': page[0] } }), at: page[2] ?? address } : { response: new Response('', { status: 404 }), at: address });
  };
  return { asked, find: async (given: string) => { const found = await workAt(given, get); return found && { key: found.key, ...readBibtex(found.bibtex)[0]!.fields } as Record<string, string>; } };
};

test('what names a work is told from what is only words', () => {
  expect(placeOf('10.1000/182')).toEqual({ doi: '10.1000/182', url: '' });
  expect(placeOf(' doi:10.1000/182. ')).toEqual({ doi: '10.1000/182', url: '' });
  expect(placeOf('https://doi.org/10.1175/1520-0469(1949)006%3C0243:TTVOFF%3E2.0.CO;2')?.doi).toBe('10.1175/1520-0469(1949)006<0243:TTVOFF>2.0.CO;2');
  for (const paper of ['1706.03762', 'arXiv:1706.03762v5', 'https://arxiv.org/abs/1706.03762v7', 'https://arxiv.org/pdf/1706.03762.pdf', 'https://www.arxiv.org/html/1706.03762v2']) expect([paper, placeOf(paper)?.doi]).toEqual([paper, '10.48550/arXiv.1706.03762']);
  expect(placeOf('https://arxiv.org/abs/math/0309136')?.doi).toBe('10.48550/arXiv.math/0309136');
  expect(placeOf('https://journals.example/article?id=10.1371/journal.pone.01&x=1')?.doi).toBe('10.1371/journal.pone.01');
  expect(placeOf('https://www.biorxiv.org/content/10.1101/2020.12.15.422761v1.full')?.doi).toBe('10.1101/2020.12.15.422761');
  expect(placeOf('https://example.com/a')).toEqual({ doi: '', url: 'https://example.com/a' });
  for (const words of ['', 'rain', '10.5', 'gunn 1949', '2026', 'https://', 'http://localhost', '10.1000/a b', '10.1000/']) expect([words, placeOf(words)]).toEqual([words, null]);
});

test('a DOI gives its entry, without what a list has no use for', async () => {
  const { find } = at({ 'https://doi.org/10.1175/Rain(1)': ['application/x-bibtex', ' @article{Gunn_1949, title={The <i>terminal</i> velocity &amp; rain}, volume={6}, ISSN={0095-9634}, url={http://dx.doi.org/10.1175/rain(1)}, DOI={10.1175/Rain(1)}, journal={Journal of Meteorology}, author={Gunn, Ross and Kinzer, Gilbert D.}, year={1949}, month=Aug, pages={243–248} }'] });
  expect(await find('10.1175/Rain(1)')).toEqual({ key: 'gunn1949', author: 'Gunn, Ross and Kinzer, Gilbert D.', title: 'The terminal velocity & rain', journal: 'Journal of Meteorology', volume: '6', pages: '243–248', year: '1949', doi: '10.1175/rain(1)' });
  expect(await find('10.1175/none')).toBeNull();
});

test('a publisher\'s page leads to the DOI in it', async () => {
  const page = '<html><head><meta name="citation_title" content="On Rain"><meta name="citation_author" content="Lovelace, Ada"><meta name="citation_author" content="Byron, Anne"><meta name="citation_doi" content="doi:10.1000/9"><meta name="citation_journal_title" content="Weather"><meta name="citation_firstpage" content="3"><meta name="citation_lastpage" content="9"><meta name="citation_publication_date" content="1843/07/02"></head></html>';
  const full = at({ 'https://journal.example/rain': ['text/html; charset=utf-8', page], 'https://doi.org/10.1000/9': ['application/x-bibtex', '@article{x, title={On Rain, in full}, author={Lovelace, Ada}, year=1843, doi={10.1000/9}}'] });
  expect(await full.find('https://journal.example/rain')).toMatchObject({ title: 'On Rain, in full' });
  // Where nobody answers for the number, the page has to do.
  expect(await at({ 'https://journal.example/rain': ['text/html', page] }).find('https://journal.example/rain')).toEqual({ key: 'lovelace1843', title: 'On Rain', author: 'Lovelace, Ada and Byron, Anne', journal: 'Weather', pages: '3–9', year: '1843', doi: '10.1000/9' });
});

test('any other page is cited by what it says of itself', async () => {
  const { find } = at({ 'https://www.blog.example/a': ['text/html', '<title>雨的声音</title><meta property="article:published_time" content="2025-03-01T00:00:00Z"><meta name="author" content="阿檐">'], 'https://blog.example/b.pdf': ['application/pdf', '%PDF'], 'https://blog.example/c': ['text/html', '<p>No name</p>'] });
  expect(await find('https://www.blog.example/a')).toEqual({ key: '阿檐2025', title: '雨的声音', author: '阿檐', year: '2025', howpublished: 'blog.example', url: 'https://www.blog.example/a' });
  expect(await find('https://blog.example/b.pdf')).toBeNull();
  expect(await find('https://blog.example/c')).toBeNull();
});

test('nothing inside this network is looked at', async () => {
  expect(await workAt('http://127.0.0.1/paper')).toBeNull();
  expect(await workAt('http://192.168.1.4:8080/paper')).toBeNull();
});

test('an entry has a name that can be cited', () => {
  expect(keyFor({ author: 'Müller-Lüdenscheidt, Ä.', year: '2020' })).toBe('mullerludenscheidt2020');
  expect(keyFor({ title: 'Rain, Again' })).toBe('rainagai');
  expect(keyFor({})).toBe('work');
});

test('two of one name are told apart by a letter', () => {
  const one = '@misc{gunn1949, title={One}}';
  const list = withWork(withWork(withWork('', one), one.replace('One', 'Two')), one.replace('One', 'Three'));
  expect(readBibtex(list).map(({ key, fields }) => [key, fields.title])).toEqual([['gunn1949', 'One'], ['gunn1949a', 'Two'], ['gunn1949b', 'Three']]);
});
