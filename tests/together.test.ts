import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-together-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(dist);
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));

const { configFrom } = await import('#core/server/config.ts');
const { openDatabase, start, Folder } = await import('#core/server/machine.ts');
const { Texts } = await import('#core/server/text.ts');
const { together } = await import('#core/shared/together.ts');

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
  const both = (was: string, mine: string, theirs: string) => {
    const { text, wish } = together([...was], [...mine], [...theirs]);
    return text.join('') === wish.join('') ? text.join('') : [text.join(''), wish.join('')];
  };
  expect(both('abc', 'Abc', 'abxc')).toBe('Abxc');
  expect(both('abc', 'ABC', 'abxc')).toBe('ABxC');
  expect(both('abc', 'xabc', 'abcy')).toBe('xabcy');
  expect(both('abc', 'ac', 'abcd')).toBe('acd');
  expect(both('abc', 'cab', 'abc')).toBe('cab');
  expect(both('abc', 'abc', 'cab')).toBe('cab');
  expect(both('abc', 'axbc', 'aybc')).toBe('ayxbc');
  expect(both('', 'a', 'b')).toBe('ba');
  expect(both('abcd', 'aXd', 'abcdE')).toBe('aXdE');
  // The same thing done twice is there once.
  expect(both('abc', 'aBc', 'aBcd')).toBe('aBcd');
  expect(both('abc', 'abxc', 'abxC')).toBe('abxC');
  expect(both('abc', 'abxC', 'abxc')).toBe('abxC');
  expect(both('abc', 'abCx', 'abcx')).toBe('abCx');
  expect(both('abc', 'abcx', 'abCx')).toBe('abCx');
  // Where both did something else to the same one, theirs stands and mine is a wish.
  expect(both('abc', 'aXc', 'aYc')).toEqual(['aYc', 'aXc']);
  expect(both('abc', 'AXc', 'aYcd')).toEqual(['AYcd', 'AXcd']);
  expect(both('abc', 'ac', 'aYc')).toEqual(['aYc', 'ac']);
  expect(both('abc', 'aXc', 'ac')).toEqual(['ac', 'aXc']);
  // Two made into one, while another came in between them.
  expect(both('abcd', 'aXd', 'abycd')).toEqual(['abycd', 'aXd']);
  expect(both('abcd', 'aXd', 'aBcd')).toEqual(['aBcd', 'aXd']);
  // Whatever they do: all of theirs is in the text, all of mine in the text or the wish, nothing is there twice.
  let seed = 7;
  const roll = (most: number) => (seed = (seed * 48_271) % 2_147_483_647) % most;
  for (let round = 0; round < 5000; round += 1) {
    const was = 'abcdef'.slice(0, roll(7));
    const change = (mark: string) => [...was].flatMap((letter) => [[letter], [letter], [letter], [], [`${letter}${mark}`], [`${mark}${roll(1e9)}`, letter], [`${mark}${roll(1e9)}`, `${letter}${mark}`]][roll(7)]!);
    const [mine, theirs] = [change('+'), change('-')];
    const { text, wish, all } = together([...was], mine, theirs);
    for (const block of [...mine, ...theirs]) if (!was.includes(block)) expect(all).toContain(block);
    for (const block of theirs) if (!was.includes(block) || mine.includes(block)) expect(text).toContain(block);
    for (const block of mine) if (!was.includes(block) || theirs.includes(block)) expect(wish).toContain(block);
    for (const all of [text, wish]) expect(new Set(all).size).toBe(all.length);
  }
});

test('what the owner writes while an agent works on all of it stays', async () => {
  const ada = as('Ada');
  const id = await begin(ada, 'One.\n\nTwo.\n\nThree.');
  const read = await ada('read_post', { post: id });
  owner(id, 'One.\n\nTwo.\n\nThe owner wrote this meanwhile.\n\nThree.');
  const wrote = await ada('edit_post', { post: id, version: read.version, markdown: 'One, better.\n\nTwo.\n\nThree, better.' });
  expect(wrote).toMatchObject({ changed: true, note: expect.stringContaining('Read it before you go on') });
  expect(now(id)).toBe('One, better.\n\nTwo.\n\nThe owner wrote this meanwhile.\n\nThree, better.');

  // Once more without reading, from what it sent.
  await ada('edit_post', { post: id, version: wrote.version, markdown: 'One, best.\n\nTwo.\n\nThree, better.' });
  expect(now(id)).toBe('One, best.\n\nTwo.\n\nThe owner wrote this meanwhile.\n\nThree, better.');
  // An agent that says no version means what it had last.
  await ada('edit_post', { post: id, markdown: 'One, best.\n\nThree, better.' });
  expect(now(id)).toBe('One, best.\n\nThe owner wrote this meanwhile.\n\nThree, better.');
});

test('in the same place the owner\'s stands, and the agent\'s waits beside it', async () => {
  const [ada, ben] = [as('Ada'), as('Ben')];
  const id = await begin(ada, 'One.\n\nTwo.\n\nThree.');
  const { version } = await ada('read_post', { post: id });
  owner(id, 'One.\n\nTwo, says the owner.\n\nThree.');
  const wrote = await ada('edit_post', { post: id, version, markdown: 'One, better.\n\nTwo, says Ada.\n\nThree.' });
  expect(wrote).toMatchObject({ changed: true, suggested: [{ was: 'the owner', becomes: 'Ada' }], why_suggested: expect.stringContaining('nothing to do again') });
  expect(now(id)).toBe('One, better.\n\nTwo, says the owner.\n\nThree.');
  // A yes puts it in like any other.
  await as('Eve')('answer_suggestion', { comment: wrote.suggested[0].comment, take: true });
  expect(now(id)).toBe('One, better.\n\nTwo, says Ada.\n\nThree.');

  // The same when the words an edit looks for are not there any more, but were when it was read.
  const other = await begin(ada, 'One.\n\nTwo.\n\nThree.');
  await ada('read_post', { post: other });
  owner(other, 'One.\n\n2.\n\nThree.');
  expect(await ada('edit_post', { post: other, edits: [{ find: 'Two.', replace: 'Two!' }, { find: 'Three.', replace: 'Three!' }] })).toMatchObject({ changed: true, suggested: [{ becomes: expect.stringContaining('Two!') }] });
  expect(now(other)).toBe('One.\n\n2.\n\nThree!');
  expect((await ada('edit_post', { post: other, edits: [{ find: 'Nine.', replace: '' }] })).error).toContain('occurs 0 times');

  // The very same slip mended by both is mended once, and nothing waits.
  const slip = await begin(ada, 'Teh end.');
  await ada('read_post', { post: slip });
  owner(slip, 'The end.');
  expect((await ada('edit_post', { post: slip, edits: [{ find: 'Teh', replace: 'The' }] })).suggested).toBeUndefined();
  expect(now(slip)).toBe('The end.');

  // A suggestion made from an old text does not strike out what came since.
  const last = await begin(ada, 'One.\n\nTwo.');
  const seen = await ada('read_post', { post: last });
  owner(last, 'One.\n\nTwo.\n\nThree, by the owner.');
  const { suggested } = await ada('suggest_edits', { post: last, version: seen.version, markdown: 'One!\n\nTwo.' });
  expect(suggested).toHaveLength(1);
  expect(suggested[0].becomes).toContain('!');

  // One that may not suggest is told.
  const dan = as('Dan');
  const plain = await begin(dan, 'One.\n\nTwo.');
  await dan('read_post', { post: plain });
  app.auth.allowAgent(app.auth.agents().find(({ name }) => name === `Dan ${known}`)!.id, { without: ['suggest'] });
  owner(plain, 'One, by the owner.\n\nTwo.');
  expect(await dan('edit_post', { post: plain, markdown: 'One, by Dan.\n\nTwo!' })).toMatchObject({ changed: true, left_out: expect.stringContaining('may not suggest') });
  expect(now(plain)).toBe('One, by the owner.\n\nTwo!');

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
  // Nothing of a text is left behind once it is gone for good.
  await ada('delete', { post: id });
  app.store.forget(id);
  expect(app.store.get('post', id)).toBeFalsy();
  expect(app.store.db.query('SELECT count(*) AS count FROM seen WHERE body = ?').get(id)).toEqual({ count: 0 });
});
