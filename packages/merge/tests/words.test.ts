import { expect, test } from 'bun:test';

import { align, contains, mergeText } from '../src/index.ts';

test('words of two in one line both stay, unless they rewrote the same ones', () => {
  expect(mergeText('How I cook noodles', 'How I cook good noodles', 'How I cook noodles at home')).toBe('How I cook good noodles at home');
  expect(mergeText('怎么煮面', '我怎么煮面', '怎么煮好面')).toBe('我怎么煮好面');
  expect(mergeText('Soup', 'Broth', 'Hot Soup')).toBe('Hot Broth');
  expect(mergeText('Rice and beans', 'Rice', 'Rice and beans')).toBe('Rice');
  // The same done twice is done once.
  expect(mergeText('Teh end', 'The end', 'The end!')).toBe('The end!');
  // Nobody wrote the word that two at one spot would make.
  expect(mergeText('怎么煮面', '怎么煮面条', '怎么煮面包')).toBeNull();
  expect(mergeText('怎么煮面', '怎么煮面条', '怎么煮饭')).toBeNull();
  expect(mergeText('', 'Noodles', 'Soup')).toBeNull();
  expect(mergeText('Soup', 'Broth', 'Stew')).toBeNull();
  // Lines are put one under the other.
  expect(mergeText('a {}\n', 'a {}\nb {}\n', 'a {}\nc {}\n', { lines: true })).toBe('a {}\nc {}\nb {}\n');
  expect(mergeText('h3 { margin: 0 }', 'h3 { margin: 1px }', 'h3 { margin: 0; color: red }', { lines: true })).toBe('h3 { margin: 1px; color: red }');
});

test('what is still there is found, and that a text has all of another in it', () => {
  expect(align(['a', 'b', 'c'], ['x', 'a', 'c'])).toEqual([1, null, 2]);
  expect(align([], ['a'])).toEqual([]);
  expect(contains('I cook good noodles', 'I cook noodles')).toBe(true);
  expect(contains('I cook noodles', 'noodles I cook')).toBe(false);
});

test('what one only takes out goes, and what the other wrote elsewhere stays', () => {
  expect(mergeText('Rice and beans', 'Rice', 'Hot Rice and beans')).toBe('Hot Rice');
  expect(mergeText('one two three', 'one three', 'one two three four')).toBe('one three four');
  expect(mergeText('a b', 'a b', 'a c')).toBe('a c');
  expect(mergeText('a b', 'a c', 'a c')).toBe('a c');
});

test('where one takes out and the other puts in, side by side, no word is made', () => {
  // The words on either side of what was taken out would meet what came.
  expect(mergeText('煮面吃', '煮吃', '煮面条吃')).toBeNull();
  expect(mergeText('煮面吃', '煮条面吃', '煮吃')).toBeNull();
  // Signs may stand beside anything.
  expect(mergeText('煮面!', '煮!', '煮面?!')).toBe('煮?!');
  expect(mergeText('(煮面', '(!煮面', '(面')).toBe('(!面');
  expect(mergeText('煮面', '!面', '煮b')).toBe('!b');
  // It is the outermost letter that meets the other, and not one further in.
  expect(mergeText('煮!', 'a_!', '煮b')).toBe('a_b');
  expect(mergeText('煮!', 'a!', '煮_b')).toBe('a_b');
  // And what came, or what was taken out, and not what stood near it.
  expect(mergeText('煮面!', '面!', '煮b!')).toBeNull();
  expect(mergeText('煮!', 'a!', '煮b')).toBeNull();
});

test('two that put something in at one spot are asked, also where it is only signs', () => {
  expect(mergeText('a b', 'a! b', 'a? b')).toBeNull();
  expect(mergeText('a - b', 'a ! b', 'a ? b')).toBeNull();
  // One of them took more along.
  expect(mergeText('a - + b', 'a ! + b', 'a ! b')).toBeNull();
  expect(mergeText('a - + b', 'a - ! b', 'a ! b')).toBeNull();
});

test('the same put in at two places is there twice', () => {
  expect(mergeText('a b c', 'x a b c', 'a b x c')).toBe('x a b x c');
});

test('two that rewrote one spot are found also behind others where they did not', () => {
  expect(mergeText('one two three four five', 'ONE two three four FIVE', 'one two THREE four fünf')).toBeNull();
  expect(mergeText('one two three four five', 'ONE two three four FIVE', 'one two THREE four five')).toBe('ONE two THREE four FIVE');
});

test('a sign made of several is one, and what stands behind it is not part of it', () => {
  // Two that choose another skin make no third hand.
  expect(mergeText('👍🏽', '👍🏿', '👍')).toBeNull();
  expect(mergeText('👨‍👩‍👧', '👨‍👩‍👦', '👨‍👨‍👧')).toBeNull();
  for (const sign of ['👍', '👍🏽', '❤️', '👨‍👩‍👧', '👩🏽‍🚀']) expect(mergeText(`${sign} one two`, `${sign} ONE two`, `${sign} one TWO`)).toBe(`${sign} ONE TWO`);
});

test('blanks are one, and signs are each their own', () => {
  expect(mergeText('a  b', 'a b', 'a   b')).toBeNull();
  expect(mergeText('a   b', 'a \nb', 'a\n b')).toBeNull();
  expect(mergeText('a (?) b', 'a [?) b', 'a (?] b')).toBe('a [?] b');
});

test('of lines, whoever took away or put in the last end has it', () => {
  const lines = (was: string, mine: string, theirs: string) => mergeText(was, mine, theirs, { lines: true });
  expect(lines('x\ny\n', 'X\ny\n', 'x\ny')).toBe('X\ny');
  expect(lines('x\ny\n', 'x\ny', 'X\ny\n')).toBe('X\ny');
  expect(lines('x\ny', 'X\ny', 'x\ny\n')).toBe('X\ny\n');
  expect(lines('x\ny', 'x\ny\n', 'X\ny')).toBe('X\ny\n');
  // One line put in before another that was rewritten.
  expect(lines('a {}\nb {}\n', 'new {}\na {}\nb {}\n', 'A {}\nb {}\n')).toBe('new {}\nA {}\nb {}\n');
});

test('blanks around a part do not count, and those within do', () => {
  expect(contains('I cook noodles', '  cook\n')).toBe(true);
  expect(contains('I cook good noodles', '  I cook noodles\n')).toBe(true);
  expect(contains('', '')).toBe(true);
  expect(contains('', 'cook')).toBe(false);
});
