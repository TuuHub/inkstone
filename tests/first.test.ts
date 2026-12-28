// What a page of the manual brings with it, so that its first picture waits for nothing.

import { expect, test } from 'bun:test';

import type { Pages } from '#core/server/app.ts';
import { openFirst, rulesFor } from '../demo/first.ts';

const page = '<div class="doc big"><p>One</p><kbd>K</kbd></div>';

test('the rules that may be about a page are kept, and those of the rest of the app are not', () => {
  const css = `@charset "utf-8";/* { */.doc{color:red}.doc>p,.card p{margin:0}.card{top:0}.doc:not(.card):hover::after{content:"}{"}:is(.doc,.card) kbd{top:1px}table td{top:2px}
[data-theme=dark] .doc{top:3px}@media (width<9px){.card{top:4px}.big{top:5px}}@media print{.card{top:6px}}@font-face{font-family:A;src:url(a)}@keyframes in{0%{top:0}to{top:1px}}:root{--a:1}`;
  expect(rulesFor(css, [page])).toBe('@charset "utf-8";.doc{color:red}.doc>p{margin:0}.doc:not(.card):hover::after{content:"}{"}:is(.doc,.card) kbd{top:1px}'
    + '[data-theme=dark] .doc{top:3px}@media (width<9px){.big{top:5px}}@font-face{font-family:A;src:url(a)}@keyframes in{0%{top:0}to{top:1px}}:root{--a:1}');
});

test('nothing outside the page is needed for its first picture, and what it runs is allowed by what it says', async () => {
  const files: Record<string, string> = {
    '/theme.js': '// Before the first paint.\ntry { early(); } catch { /* never mind */ }\n',
    '/assets/index-a.css': '.doc{top:0}.card{top:1px}',
    '/assets/reader-b.js': 'import{a}from"./one-c.js";import"./two-d.js";const late=()=>import("./late-e.js");',
    '/assets/one-c.js': 'import{b}from"./two-d.js"',
    '/assets/two-d.js': '',
  };
  const index = `<html><head><script src="/theme.js"></script><script type="module" crossorigin src="/assets/index-a.js"></script><link rel="stylesheet" crossorigin href="/assets/index-a.css"><link rel="later" href="/assets/reader-b.js"></head><body>${page}</body></html>`;
  const pages: Pages = { index: async () => index, file: async (path) => new Response(files[path] ?? null, { status: path in files ? 200 : 404 }) };
  const first = (await openFirst(pages, () => [page]))!;
  const [head, body] = first.into(index).split('</head>') as [string, string];
  const run = [...head.matchAll(/<script>([\s\S]*?)<\/script>/gu)].map(([, script]) => script!);
  expect(run[0]).toBe('try { early(); } catch { /* never mind */ }');
  // The other waits for the letters that the words are set in.
  expect(run).toHaveLength(2);
  expect(first.allowed).toBe(run.map((script) => `'sha256-${new Bun.CryptoHasher('sha256').update(script).digest('base64')}'`).join(' '));
  expect(head).toContain('<style>.doc{top:0}</style>');
  expect(head).not.toMatch(/theme\.js|rel="stylesheet"/u);
  // The app needs the rest, and comes after the text.
  expect(body).toEndWith('<link rel="stylesheet" crossorigin href="/assets/index-a.css"></body></html>');
  expect([...head.matchAll(/modulepreload" crossorigin href="([^"]*)/gu)].map(([, path]) => path)).toEqual(['/assets/reader-b.js', '/assets/one-c.js', '/assets/two-d.js']);
  // While it is worked on nothing is built, and it is left as it is.
  expect(await openFirst({ ...pages, index: async () => '<html></html>' }, () => [])).toBeNull();
});
