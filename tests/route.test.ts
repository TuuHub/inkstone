// The addresses of the app: what is written down for a place leads to it, and
// those that somebody kept from before still lead somewhere.

import { createMemoryHistory } from '@tanstack/react-router';
import { expect, test } from 'bun:test';

import type { Place, Route } from '../src/client/route.ts';

// There is no browser here to keep the address, and another test may have left something that looks like one.
Reflect.deleteProperty(globalThis, 'document');
const { addressOf, read, router, SECTIONS, SHELVES, to } = await import('../src/client/route.ts');
router.update({ history: createMemoryHistory() } as never);
const at = (path: string): Route => read(router.matchRoutes(router.buildLocation({ href: path } as never)).at(-1));

test('a place has one address, and the address leads there', () => {
  const places: [Place, string, Route][] = [
    [to.shelf(), '/', { page: 'posts', space: 'default', shelf: 'all' }],
    ...SHELVES.slice(1).map((shelf): [Place, string, Route] => [to.shelf(shelf), `/${shelf}`, { page: 'posts', space: 'default', shelf }]),
    [to.shelf('all', 'x1'), '/s/x1', { page: 'posts', space: 'x1', shelf: 'all' }],
    [to.shelf('drafts', 'x1'), '/s/x1/drafts', { page: 'posts', space: 'x1', shelf: 'drafts' }],
    [to.post('p1'), '/p/p1', { page: 'post', id: 'p1', lang: null }],
    [to.text({ id: 'p1', lang: 'zh' }, 'zh'), '/p/p1', { page: 'post', id: 'p1', lang: null }],
    [to.text({ id: 'p1', lang: 'zh' }, 'en-GB'), '/p/p1/en-GB', { page: 'post', id: 'p1', lang: 'en-GB' }],
    [to.spaces(), '/spaces', { page: 'spaces' }],
    [to.tags(), '/tags', { page: 'tags' }],
    [to.templates(), '/templates', { page: 'templates' }],
    [to.tag('t1'), '/tags/t1', { page: 'tag', id: 't1' }],
    [to.doc(), '/docs/start', { page: 'docs', doc: 'start' }],
    [to.doc('write', 'pictures'), '/docs/write#pictures', { page: 'docs', doc: 'write' }],
    ...SECTIONS.map((section): [Place, string, Route] => [to.settings(section), `/settings/${section}`, { page: 'settings', section }]),
    [to.settings('blocks', 'recipe'), '/settings/blocks/recipe', { page: 'settings', section: 'blocks', item: 'recipe' }],
  ];
  for (const [place, address, route] of places) {
    expect(addressOf(place)).toBe(address);
    expect(at(address)).toEqual(route);
  }
});

test('the form for a problem has an address, with the list behind it', () => {
  expect(at('/report')).toEqual({ page: 'posts', space: 'default', shelf: 'all' });
});

test('an address from before, or half of one, leads to what comes nearest', () => {
  expect(at('/settings')).toMatchObject({ page: 'settings', section: null });
  for (const [old, now] of [['languages', 'write'], ['features', 'site'], ['authors', 'site'], ['sites', 'site'], ['people', 'team'], ['agents', 'team'], ['storage', 'data'], ['transfer', 'data'], ['import', 'data'], ['nothing', 'look']]) {
    expect([old, at(`/settings/${old}`)]).toMatchObject([old, { page: 'settings', section: now }]);
  }
  expect(at('/docs')).toEqual({ page: 'docs', doc: 'start' });
  expect(at('/docs/zh/write')).toEqual({ page: 'docs', doc: 'write' });
  for (const path of ['/p', '/s', '/login', '/nothing', '/a/b/c/d']) expect([path, at(path)]).toEqual([path, { page: 'posts', space: 'default', shelf: 'all' }]);
});
