// Lists stay as they were, whatever order the posts come in.

import { expect, test } from 'bun:test';

import { byDay, inOrder } from '../src/client/parts.tsx';
import type { Post } from '../src/shared/model.ts';

test('two posts of the same moment do not change places', () => {
  const at = '2026-06-20T08:00:00.000Z';
  const [one, two, later] = ['post-1', 'post-2', 'post-0'].map((id, index) => ({ id, updatedAt: index === 2 ? '2026-06-21T08:00:00.000Z' : at, createdAt: at, archivedAt: null, deferred: '', live: null, due: null, stage: 'idea' }) as unknown as Post);
  const ids = (posts: Post[]) => posts.map(({ id }) => id);
  for (const list of [inOrder, byDay]) expect(ids(list([one!, two!]))).toEqual(ids(list([two!, one!])));
  expect(ids(inOrder([two!, one!, later!]))).toEqual(['post-0', 'post-1', 'post-2']);
});
