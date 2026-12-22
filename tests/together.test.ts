import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-together-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(dist);
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));

const { configFrom } = await import('../src/server/config.ts');
const { openDatabase, start, Folder } = await import('../src/server/machine.ts');
const { Texts } = await import('../src/server/text.ts');
const { Clash, together } = await import('../src/server/together.ts');

const port = 4794;
const { app, server } = start(configFrom({}, { PORT: String(port), ORIGIN: `http://localhost:${port}` }), { db: openDatabase(':memory:'), dist, ground: new Folder(join(folder, 'media')) });
afterAll(() => { void server.stop(true); });
let known = 0;
const as = (name: string) => {
  const { key } = app.auth.addAgent(`${name} ${known += 1}`, 'publish')!;
  return async (tool: string, args: object = {}) => {
    const response = await fetch(`http://localhost:${port}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }) });
    const { result: { content: [{ text }], isError } } = await response.json() as { result: { content: { text: string }[]; isError?: boolean } } as any;
    return isError ? { error: text } : JSON.parse(text);
  };
};
const texts = new Texts([]);
/** What the owner has in the editor, all at once. */
const owner = (id: string, markdown: string) => {
  const doc = app.store.doc(id);
  app.store.write(id, texts.difference(doc, texts.fromMarkdown(markdown, texts.read(doc)))!, 'owner');
};
const now = (id: string) => texts.toMarkdown(texts.read(app.store.doc(id)));
let made = 0;
const begin = async (call: ReturnType<typeof as>, markdown: string) => String((await call('create_post', { title: `Text ${made += 1}`, slug: `text-${made}`, markdown })).id);

test('two hands in one text: block by block, both stay', () => {
  const both = (was: string, mine: string, theirs: string) => together([...was], [...mine], [...theirs]).join('');
  expect(both('abc', 'Abc', 'abxc')).toBe('Abxc');
  expect(both('abc', 'ABC', 'abxc')).toBe('ABxC');
  expect(both('abc', 'xabc', 'abcy')).toBe('xabcy');
  expect(both('abc', 'ac', 'abcd')).toBe('acd');
  expect(both('abc', 'cab', 'abc')).toBe('cab');
  expect(both('abc', 'abc', 'cab')).toBe('cab');
  // The same thing done twice is done once.
  expect(both('abc', 'aBc', 'aBcd')).toBe('aBcd');
  expect(both('abc', 'axbc', 'aybc')).toBe('ayxbc');
  expect(both('', 'a', 'b')).toBe('ba');
  expect(both('abcd', 'aXd', 'abcdE')).toBe('aXdE');
  const clash = (was: string, mine: string, theirs: string) => { try { return both(was, mine, theirs); } catch (error) { return error instanceof Clash ? error.blocks : error; } };
  expect(clash('abc', 'aXc', 'aYc')).toEqual(['b']);
  expect(clash('abc', 'ac', 'aYc')).toEqual(['b']);
  expect(clash('abc', 'abxc', 'abxC')).toEqual(['c']);
  // Two made into one, while another came in between them.
  expect(clash('abcd', 'aXd', 'abycd')).toEqual(['c']);
  expect(clash('abcd', 'aXd', 'aBcd')).toEqual(['b']);
  // Whatever comes of it, nothing either of them wrote is lost without a word.
  const letters = 'abcdef';
  let seed = 7;
  const roll = (most: number) => (seed = (seed * 48_271) % 2_147_483_647) % most;
  for (let round = 0; round < 3000; round += 1) {
    const was = letters.slice(0, roll(7));
    const change = (mark: string) => [...was].flatMap((letter) => [[letter], [letter], [letter], [], [`${letter}${mark}`], [`${mark}${roll(1e9)}`, letter]][roll(6)]!);
    const [mine, theirs] = [change('+'), change('-')];
    try {
      const made = together([...was], mine, theirs);
      for (const block of [...mine, ...theirs]) if (!was.includes(block)) expect(made).toContain(block);
      for (const letter of was) if (mine.includes(letter) && theirs.includes(letter)) expect(made).toContain(letter);
      expect(new Set(made).size).toBe(made.length);
    } catch (error) { if (!(error instanceof Clash)) throw error; }
  }
});

test('what the owner writes while an agent works on all of it stays', async () => {
  const ada = as('Ada');
  const id = await begin(ada, 'One.\n\nTwo.\n\nThree.');
  const read = await ada('read_post', { post: id });
  owner(id, 'One.\n\nTwo.\n\nThe owner wrote this meanwhile.\n\nThree.');
  const wrote = await ada('edit_post', { post: id, version: read.version, markdown: 'One, better.\n\nTwo.\n\nThree, better.' });
  expect(wrote).toMatchObject({ changed: true, note: expect.stringContaining('read it before you go on') });
  expect(now(id)).toBe('One, better.\n\nTwo.\n\nThe owner wrote this meanwhile.\n\nThree, better.');

  // Once more without reading, from what it sent.
  await ada('edit_post', { post: id, version: wrote.version, markdown: 'One, best.\n\nTwo.\n\nThree, better.' });
  expect(now(id)).toBe('One, best.\n\nTwo.\n\nThe owner wrote this meanwhile.\n\nThree, better.');
  // An agent that says no version means what it had last.
  await ada('edit_post', { post: id, markdown: 'One, best.\n\nThree, better.' });
  expect(now(id)).toBe('One, best.\n\nThe owner wrote this meanwhile.\n\nThree, better.');
});

test('in the same place nobody is written over', async () => {
  const [ada, ben] = [as('Ada'), as('Ben')];
  const id = await begin(ada, 'One.\n\nTwo.\n\nThree.');
  const { version } = await ada('read_post', { post: id });
  owner(id, 'One.\n\nTwo, says the owner.\n\nThree.');
  const { error } = await ada('edit_post', { post: id, version, markdown: 'One.\n\nTwo, says Ada.\n\nThree.' });
  expect(error).toContain('Nothing was changed');
  expect(error).toContain('"Two."');
  expect(now(id)).toBe('One.\n\nTwo, says the owner.\n\nThree.');
  // As a suggestion the same: what the owner wrote is not struck out.
  const { suggested } = await ada('suggest_edits', { post: id, version, markdown: 'One.\n\nTwo.\n\nThree!' });
  expect(suggested).toHaveLength(1);
  expect(suggested[0].becomes).toContain('!');

  // Who has not read it does not write over it, but may write where nothing is.
  expect((await ben('edit_post', { post: id, markdown: 'Mine.' })).error).toContain('Read the post first');
  expect((await ben('edit_post', { post: id, version: 'nonsense', markdown: 'Mine.' })).error).toContain('no version');
  await ben('read_post', { post: id });
  expect(await ben('edit_post', { post: id, markdown: 'Mine.' })).toMatchObject({ changed: true });
  expect(now(id)).toBe('Mine.');
  const empty = await begin(ada, '');
  expect(await ben('edit_post', { post: empty, markdown: 'First.' })).toMatchObject({ changed: true });
});

test('small edits and the whole text go together', async () => {
  const ada = as('Ada');
  const id = await begin(ada, 'One.\n\nTwo.\n\nThree.');
  await ada('read_post', { post: id });
  owner(id, 'One.\n\nTwo.\n\nThree.\n\nFour, by the owner.');
  const { version } = await ada('edit_post', { post: id, edits: [{ find: 'Two.', replace: 'Two, better.' }] });
  await ada('edit_post', { post: id, version, markdown: 'One.\n\nTwo, best.\n\nThree.' });
  expect(now(id)).toBe('One.\n\nTwo, best.\n\nThree.\n\nFour, by the owner.');
  // Nothing of a text is left behind when it is deleted.
  await ada('set_post', { post: id, archived: true });
  await ada('delete', { post: id });
  expect(app.store.get('post', id)).toBeFalsy();
  expect(app.store.db.query('SELECT count(*) AS count FROM seen WHERE body = ?').get(id)).toEqual({ count: 0 });
});
