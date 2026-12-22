import { expect, test } from 'bun:test';

import { bring, mixWords } from '../src/shared/merge.ts';

const one = (field: string, was: unknown, mine: unknown, now: unknown, gives = false) => bring({ [field]: was }, { [field]: mine }, { [field]: now }, () => gives);

test('words of two in one line both stay, unless they rewrote the same ones', () => {
  expect(mixWords('How I cook noodles', 'How I cook good noodles', 'How I cook noodles at home')).toBe('How I cook good noodles at home');
  expect(mixWords('怎么煮面', '我怎么煮面', '怎么煮好面')).toBe('我怎么煮好面');
  expect(mixWords('Soup', 'Broth', 'Hot Soup')).toBe('Hot Broth');
  expect(mixWords('Rice and beans', 'Rice', 'Rice and beans')).toBe('Rice');
  // The same done twice is done once.
  expect(mixWords('Teh end', 'The end', 'The end!')).toBe('The end!');
  // Nobody wrote the word that two at one spot would make.
  expect(mixWords('怎么煮面', '怎么煮面条', '怎么煮面包')).toBeNull();
  expect(mixWords('怎么煮面', '怎么煮面条', '怎么煮饭')).toBeNull();
  expect(mixWords('', 'Noodles', 'Soup')).toBeNull();
  expect(mixWords('Soup', 'Broth', 'Stew')).toBeNull();
  // Lines are put one under the other.
  expect(mixWords('a {}\n', 'a {}\nb {}\n', 'a {}\nc {}\n', true)).toBe('a {}\nc {}\nb {}\n');
  expect(mixWords('h3 { margin: 0 }', 'h3 { margin: 1px }', 'h3 { margin: 0; color: red }', true)).toBe('h3 { margin: 1px; color: red }');
});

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
  // One helped twice.
  const credit = (note: string) => ({ ai: 'lab/model', note });
  expect(one('credits', [credit('one')], [credit('one'), credit('two')], [credit('one')]).set.credits).toEqual([credit('one'), credit('two')]);
});

test('of one choice the later stands, and an agent gives way', () => {
  expect(one('visibility', 'public', 'unlisted', 'public').set).toEqual({ visibility: 'unlisted' });
  expect(one('slug', 'a', 'b', 'c').set).toEqual({ slug: 'b' });
  expect(one('slug', 'a', 'b', 'c', true)).toEqual({ set: { slug: 'c' }, over: {}, kept: ['slug'] });
  // Sent along as it was read, so there is no wish in it.
  expect(one('featured', false, false, true).set).toEqual({ featured: true });
  // Nobody knows what its writer saw.
  expect(bring({}, { title: 'Mine' }, { title: 'Theirs' }).set).toEqual({ title: 'Mine' });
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
  expect(one('title:en', '', 'Broth', 'Stew', true)).toEqual({ set: { 'title:en': 'Stew' }, over: { 'title:en': { words: 'Broth', mine: true } }, kept: ['title:en'] });
  // Half a word of what stands there whole.
  expect(one('title', '', 'Noo', 'Noodles', true).over).toEqual({});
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
