import { expect, test } from 'bun:test';

import { createMerge, type Fields, type Kind } from '../src/index.ts';

const KINDS: Record<string, Kind> = { tags: 'list', authors: 'list', title: 'text', css: 'lines' };
const kindOf = (field: string) => KINDS[field];
const { mergeRecord, rebase } = createMerge({ kindOf });
const one = (field: string, was: unknown, mine: unknown, now: unknown, gives = false) => mergeRecord({ [field]: was }, { [field]: mine }, { [field]: now }, () => gives);

test('what one puts in a list and what another takes out of it both count', () => {
  const list = (was: string, mine: string, now: string) => (one('tags', [...was], [...mine], [...now]).set.tags as string[]).join('');
  expect(list('', 'a', 'b')).toBe('ba');
  expect(list('ab', 'a', 'abc')).toBe('ac');
  expect(list('ab', 'abc', 'b')).toBe('bc');
  expect(list('abc', 'abc', '')).toBe('');
  // The order is that of whoever changed it.
  expect(list('abc', 'cab', 'abcd')).toBe('cdab');
  expect(list('abc', 'abcx', 'bac')).toBe('bacx');
  expect(list('abc', 'xabc', 'abcy')).toBe('xabcy');
  // Two put in the same one.
  expect(list('a', 'ab', 'ab')).toBe('ab');

  const [ann, ben, cat] = ['Ann', 'Ben', 'Cat'].map((name) => ({ id: name, name, url: '' })) as [object, object, object];
  expect(one('authors', [ann], [ann, ben], [ann, cat]).set.authors).toEqual([ann, cat, ben]);
  // Two that changed different things of one author.
  expect(one('authors', [ann], [{ ...ann, name: 'Anna' }], [{ ...ann, url: 'https://ann.example' }]).set.authors).toEqual([{ id: 'Ann', name: 'Anna', url: 'https://ann.example' }]);
});

test('of one choice the later stands, and an agent gives way', () => {
  expect(one('visibility', 'public', 'unlisted', 'public').set).toEqual({ visibility: 'unlisted' });
  expect(one('slug', 'a', 'b', 'c').set).toEqual({ slug: 'b' });
  expect(one('slug', 'a', 'b', 'c', true)).toEqual({ set: { slug: 'c' }, over: {}, kept: ['slug'] });
  // Sent along as it was read, so there is no wish in it.
  expect(one('featured', false, false, true).set).toEqual({ featured: true });
  // Nobody knows what its writer saw.
  expect(mergeRecord({}, { title: 'Mine' }, { title: 'Theirs' }).set).toEqual({ title: 'Mine' });
});

test('who gives way does so inside a list as well', () => {
  const ann = { id: 'Ann', name: 'Ann', bio: 'Old', url: '' };
  const [agent, owner, ben] = [{ ...ann, bio: 'Agent' }, { ...ann, bio: 'Owner' }, { ...ann, id: 'Ben' }];
  expect(one('authors', [ann], [agent, ben], [owner], true)).toEqual({ set: { authors: [owner, ben] }, over: {}, kept: ['authors'] });
  expect(one('authors', [ann], [agent], [owner]).set.authors).toEqual([agent]);
  // What it did not touch did not give way.
  expect(one('authors', [ann], [ann, ben], [owner], true)).toEqual({ set: { authors: [owner, ben] }, over: {}, kept: [] });
  expect(one('authors', [ann], [{ ...ann, url: 'https://ann.example' }], [owner], true)).toEqual({ set: { authors: [{ ...owner, url: 'https://ann.example' }] }, over: {}, kept: [] });
  // Thrown out by one while the other was at work on it.
  expect(one('authors', [ann, ben], [ben], [owner, ben], true)).toEqual({ set: { authors: [owner, ben] }, over: {}, kept: ['authors'] });
  expect(one('authors', [ann, ben], [ben], [ann, ben], true)).toEqual({ set: { authors: [ben] }, over: {}, kept: [] });
  expect(one('authors', [ann, ben], [agent, ben], [ben], true)).toEqual({ set: { authors: [ben] }, over: {}, kept: ['authors'] });
});

test('words that gave way are not gone', () => {
  expect(one('title', 'Soup', 'Broth', 'Stew')).toEqual({ set: { title: 'Broth' }, over: { title: { words: 'Stew', mine: false } }, kept: [] });
  expect(one('title', '', 'Broth', 'Stew', true)).toEqual({ set: { title: 'Stew' }, over: { title: { words: 'Broth', mine: true } }, kept: ['title'] });
  // Half a word of what stands there whole.
  expect(one('title', '', 'Noo', 'Noodles', true).over).toEqual({});
});

test('what a thing in a list goes by can be said', () => {
  const [was, mine, theirs]: Fields[] = [[{ sku: 1, name: 'Pot' }], [{ sku: 1, name: 'Big pot' }], [{ sku: 1, name: 'Pot' }, { sku: 2, name: 'Pan' }]].map((authors) => ({ authors }));
  const shop = createMerge({ kindOf, nameOf: ({ sku }) => `sku ${sku}` });
  expect(shop.mergeRecord(was!, mine!, theirs!).set.authors).toEqual([{ sku: 1, name: 'Big pot' }, { sku: 2, name: 'Pan' }]);
  // Two of one name are two.
  expect(shop.mergeRecord(was!, { authors: [{ sku: 1, name: 'Pot' }, { sku: 1, name: 'Lid' }] }, was!).set.authors).toHaveLength(2);
});

test('who goes on with a change of theirs starts from what it became', () => {
  // Ann made "Soup" into "Good soup" while Ben made it "Soup of the day". Hers got there, and she writes on.
  const made = { was: { title: 'Soup' }, set: { title: 'Good Soup', slug: 'soup' } };
  expect(rebase(made, { title: 'Soup of the day' })).toEqual({ title: 'Good Soup of the day', slug: 'soup' });
});

test('whatever two do to a list, nothing is there twice and nothing is lost', () => {
  let seed = 11;
  const roll = (most: number) => (seed = (seed * 48_271) % 2_147_483_647) % most;
  for (let round = 0; round < 5000; round += 1) {
    const was = [...'abcdef'.slice(0, roll(7))];
    const change = (mark: string) => {
      const list = was.filter(() => roll(4) > 0);
      for (let n = roll(3); n > 0; n -= 1) list.splice(roll(list.length + 1), 0, `${mark}${n}`);
      if (roll(3) === 0) list.reverse();
      return list;
    };
    const [mine, now] = [change('x'), change('y')];
    const both = one('tags', was, mine, now).set.tags as string[];
    expect(new Set(both).size).toBe(both.length);
    expect([...both].sort()).toEqual([...was.filter((name) => mine.includes(name) && now.includes(name)), ...mine.filter((name) => !was.includes(name)), ...now.filter((name) => !was.includes(name))].sort());
  }
});
