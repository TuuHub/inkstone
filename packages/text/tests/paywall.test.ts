import { expect, test } from 'bun:test';

import { freePart, Texts } from '../src/index.ts';
import { PAYWALL_MARK } from '../src/paywall-sign.ts';

const texts = new Texts();
const SIGN = '<!--members-only-->';
const read = (markdown: string) => texts.fromMarkdown(markdown);
const free = (markdown: string) => { const part = freePart(read(markdown)); part?.check(); return part && texts.toMarkdown(part); };

test('the sign comes and goes as Ghost writes it', () => {
  const text = `Free.\n\n${SIGN}\n\nPaid.`;
  expect(texts.toMarkdown(read(text))).toBe(text);
  expect(texts.html(read(text))).toBe(`<p>Free.</p>${SIGN}<p>Paid.</p>`);
  expect(free(text)).toBe('Free.');
  expect(free('Free.')).toBeNull();
  expect(free(`${SIGN}\n\nPaid.`)).toBe('');
  // Written with room in it, and by WordPress.
  for (const sign of ['<!-- members-only -->', '<!-- wp:jetpack/paywall /-->', '<!-- wp:jetpack/paywall -->']) expect(texts.toMarkdown(read(text.replace(SIGN, sign)))).toBe(text);
  // Other comments are still nothing, and code says what it says.
  for (const other of ['Free.\n\n<!-- more -->\n\nFree.', `Write \`${SIGN}\` there.`, `\`\`\`\n${SIGN}\n\`\`\``]) expect(free(other)).toBeNull();
});

test('a sign that is never finished is given up at once', () => {
  for (const begin of ['<!--members-only', '<!--wp:jetpack/paywall']) for (const rest of [' '.repeat(200_000), begin.repeat(20_000)]) expect(PAYWALL_MARK.test(begin + rest)).toBe(false);
}, 2000);

test('it cuts wherever somebody put it, and rather too early than too late', () => {
  expect(texts.toMarkdown(read(`Free ${SIGN} paid`))).toBe(`Free\n\n${SIGN}\n\npaid`);
  expect(texts.toMarkdown(read(`**Free ${SIGN} paid**`))).toBe(`**Free**\n\n${SIGN}\n\n**paid**`);
  expect(free(`Free\n${SIGN}\npaid`)).toBe('Free');
  expect(free(`## Free ${SIGN} paid`)).toBe('## Free');
  expect(free(`Free.\n\n- one\n- two ${SIGN} paid`)).toBe('Free.');
  expect(free(`Free.\n\n| a | b |\n| - | - |\n| c ${SIGN} paid | d |`)).toBe('Free.');
  expect(free(`Free.\n\n<form>${SIGN}paid</form>`)).toBe('Free.');
  expect(free(`Free.\n\n${SIGN}\n\nPaid.\n\n${SIGN}\n\nPaid.`)).toBe('Free.');
});

test('notes and works come with the words that speak of them, and no others', () => {
  const notes = `Free[^1].\n\n${SIGN}\n\nPaid[^2].\n\n[^1]: A free note.\n\n[^2]: A paid note.`;
  expect(free(notes)).toBe('Free[^1].\n\n[^1]: A free note.');
  const work = (key: string) => `@book{${key},\n  title = {About ${key}},\n  author = {Lin, ${key}}\n}`;
  const cited = free(`Free [@one].\n\n${SIGN}\n\nPaid [@two].\n\n\`\`\`bibtex references\n${work('one')}\n\n${work('two')}\n\`\`\``)!;
  expect(cited).toContain('About one');
  expect(cited).not.toContain('two');
  expect(free(`Free.\n\n${SIGN}\n\nPaid [@two].\n\n\`\`\`bibtex references\n${work('two')}\n\`\`\``)).toBe('Free.');
});

test('what a text begins with ends there too', () => {
  expect(texts.opening(read(`Free.\n\n${SIGN}\n\nPaid.`))).toBe('Free.');
  expect(texts.opening(read(`${SIGN}\n\nPaid.`))).toBe('');
});
