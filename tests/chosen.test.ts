// Several posts chosen at once: which ones, and what comes along with them.

import { expect, test } from 'bun:test';

import { fromTheTop, placed, topmost, type Post } from '#core/shared/model.ts';
import { lyingIn } from '../src/client/chosen.ts';

test('those chosen lie in the order of the list, each once', () => {
  expect(lyingIn(['a', 'b', 'c', 'd'], ['c', 'a', 'c'])).toEqual(['a', 'c']);
  // The same one can stand in two lists of the sidebar. The first counts.
  expect(lyingIn(['a', 'b', 'a', 'c'], ['c', 'b', 'a'])).toEqual(['a', 'b', 'c']);
  // What was chosen elsewhere keeps its order, ahead of what is here.
  expect(lyingIn(['a', 'b'], ['y', 'b', 'x', 'a'])).toEqual(['y', 'x', 'a', 'b']);
});

test('those above go before what lies under them', () => {
  const all = [['page', 'part'], ['other', ''], ['part', 'book'], ['book', '']].map(([id, under]) => ({ id, under }) as Post);
  expect(fromTheTop(all, all).map(({ id }) => id)).toEqual(['other', 'book', 'part', 'page']);
});

test('what lies under one that was chosen goes along with it, and not by itself', () => {
  const [book, part, page, other] = [['book', ''], ['part', 'book'], ['page', 'part'], ['other', '']].map(([id, under]) => ({ id, under }) as Post);
  const all = [book!, part!, page!, other!];
  const ids = (chosen: Post[]) => topmost(all, chosen).map(({ id }) => id);
  expect(ids([page!, book!, other!])).toEqual(['book', 'other']);
  expect(ids([part!, page!])).toEqual(['part']);
  expect(ids([page!, other!])).toEqual(['page', 'other']);
});

test('one that was changed while it was asked is not put there twice', () => {
  const [d, a, e, b] = ['d', 'a', 'e', 'b'].map((id) => ({ id }) as Post);
  const ids = (where: 'before' | 'in' | 'after') => placed([d!, { ...a! }, e!], [a!, b!], 'd', where).map(({ id }) => id).join('');
  expect([ids('before'), ids('after'), ids('in')]).toEqual(['abde', 'dabe', 'deab']);
});
