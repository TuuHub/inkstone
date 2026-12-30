// Two that wrote in one text apart, and then hear of each other: on the code that brings them
// together (`reconcile`, merge/src/reconcile.ts) and on the store that takes the change in (in
// memory, with what merge/src/lost.ts finds out for it). Each side adds words, changes and takes
// out words, parts a paragraph, turns one into a heading, joins two and throws one out. And a
// whole new text written over the shared one, as an agent's is (`writeShared`, text/src/yjs.ts),
// while somebody types in a paragraph of it.
//
// Covers: what either of them put in stands in the text or beside it, unless it is said that
// something has no place; where neither parted, joined or turned anything, what one of them took
// out of a paragraph that the other left as it was stays out; taken in as it comes, what is not in
// the text is in an earlier state of it that is kept. What is written over it is what it says then,
// nothing is written twice, and what is typed meanwhile into a paragraph that stays as it was is
// still there.
// Bounds: three paragraphs of three words, one to three moves on each side, three thousand meetings
// brought together, a thousand taken in as they come and a thousand written over.
// Not here: marks, lists and tables, more than two (tests/model/sync.tear.ts has the line), and
// random chains of letters (packages/merge/tests/meetings.ts). A short stretch that one parted off,
// while the other wrote in it or turned the line into something else, is not always found again:
// its words are then run together with the next, or stand twice.

const root = process.env.ROOT ?? new URL('../..', import.meta.url).pathname;
const Y = await import('yjs');
const { reconcile } = await import(`${root}/packages/merge/src/reconcile.ts`) as typeof import('#merge/reconcile.ts');
const { openDatabase } = await import(`${root}/packages/core/src/server/machine.ts`) as typeof import('#core/server/machine.ts');
const { Store } = await import(`${root}/packages/core/src/server/store.ts`) as typeof import('#core/server/store.ts');
const { readShared, textIn, writeShared } = await import(`${root}/packages/text/src/yjs.ts`) as typeof import('#text/yjs.ts');
const { Texts } = await import(`${root}/packages/core/src/server/text.ts`) as typeof import('#core/server/text.ts');
const { inflateRawSync } = await import('node:zlib');
type Doc = import('yjs').Doc;
type Element = import('yjs').XmlElement;
type Text = import('yjs').XmlText;

let seed = Number(process.env.SEED ?? 1) * 7919;
const next = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 16) % n;
const pick = <T>(of: readonly T[]): T => of[next(of.length)]!;

const BEGIN = ['apple', 'bridge', 'cloud', 'desert', 'engine', 'forest', 'guitar', 'harbor', 'island'];
const ADDED = ['jungle', 'kettle', 'lantern', 'meadow', 'needle', 'orchid', 'pepper', 'quartz', 'rabbit', 'saddle', 'timber', 'velvet', 'walnut', 'yogurt', 'zipper', 'copper', 'falcon', 'magnet'];

const fragment = (doc: Doc) => doc.getXmlFragment('default');
const block = (kind: string, said: string): Element => {
  const element = new Y.XmlElement(kind);
  element.insert(0, [new Y.XmlText(said)]);
  return element;
};
const textOf = (doc: Doc, at: number) => (fragment(doc).get(at) as Element).get(0) as Text;
const plain = (text: Text) => (text.toDelta() as { insert: string }[]).map(({ insert }) => insert).join('');
const lines = (doc: Doc) => fragment(doc).toArray().map((_, at) => plain(textOf(doc, at)));
const wordsOf = (doc: Doc): string[] => lines(doc).join(' ').match(/[a-z]+/gu) ?? [];

interface Side { doc: Doc; added: string[]; taken: Set<string>; /** What it parted, joined or turned, and what was written in that. */ moved: Set<string>; did: string[] }

/** One thing that somebody does in an editor. */
function move(side: Side, spare: string[]): void {
  const { doc } = side;
  if (!fragment(doc).length) return;
  const at = next(fragment(doc).length);
  const text = textOf(doc, at);
  const said = plain(text);
  const words = [...said.matchAll(/[a-z]+/gu)];
  const op = pick(['add', 'add', 'add', 'change', 'take', 'part', 'turn', 'join', 'drop'] as const);
  side.did.push(`${op} ${at}`);
  doc.transact(() => {
    if (op === 'add') {
      const word = spare.pop()!;
      const after = words.length ? pick(words) : null;
      text.insert(after ? after.index + after[0].length : said.length, ` ${word}`);
      side.added.push(word);
    } else if (op === 'change' || op === 'take') {
      if (!words.length) return;
      const { 0: word, index } = pick(words);
      text.delete(index, word.length);
      side.taken.add(word);
      if (op === 'change') { const other = spare.pop()!; text.insert(index, other); side.added.push(other); }
    } else if (op === 'part') {
      if (words.length < 2) return;
      const { index } = pick(words.slice(1));
      const rest = said.slice(index);
      text.delete(index, rest.length);
      fragment(doc).insert(at + 1, [block('paragraph', rest)]);
      for (const word of rest.match(/[a-z]+/gu)!) side.moved.add(word);
    } else if (op === 'turn') {
      fragment(doc).delete(at, 1);
      fragment(doc).insert(at, [block('heading', said)]);
      for (const [word] of words) side.moved.add(word);
    } else if (op === 'join') {
      if (!at) return;
      fragment(doc).delete(at, 1);
      const before = textOf(doc, at - 1);
      const seam = before.length;
      // As Backspace does it, and the space is typed after.
      before.insert(seam, said);
      before.insert(seam, ' ');
      for (const [word] of words) side.moved.add(word);
    } else if (fragment(doc).length > 1) {
      fragment(doc).delete(at, 1);
      for (const [word] of words) side.taken.add(word);
    }
  });
}

const broke = new Map<string, string>();
const note = (rule: string, said: string) => { if (!broke.has(rule)) broke.set(rule, said); };

/** A text and two that go on from it on their own. */
function meeting() {
  const base = new Y.Doc();
  base.clientID = 1;
  fragment(base).push([0, 1, 2].map((at) => block('paragraph', BEGIN.slice(at * 3, at * 3 + 3).join(' '))));
  const spare = ADDED.toSorted(() => next(3) - 1);
  const [mine, theirs] = [2, 3].map((client): Side => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(base));
    doc.clientID = client;
    return { doc, added: [], taken: new Set(), moved: new Set(), did: [] };
  }) as [Side, Side];
  for (const side of [mine, theirs]) for (let count = 1 + next(3); count > 0; count -= 1) move(side, spare);
  const said = `mine: ${mine.did.join(', ')} → ${JSON.stringify(lines(mine.doc))}; theirs: ${theirs.did.join(', ')} → ${JSON.stringify(lines(theirs.doc))}`;
  return { base: Y.encodeStateAsUpdate(base), mine, theirs, said };
}

const docOf = (...updates: Uint8Array[]) => { const doc = new Y.Doc(); for (const update of updates) Y.applyUpdate(doc, update); return doc; };

let [met, changed] = [0, 0];
for (let run = 0; run < 3000; run += 1) {
  const { base, mine, theirs, said } = meeting();
  // As the server has it, which still knows what a letter was that was taken out lately.
  const [a, b] = [Y.encodeStateAsUpdate(mine.doc), Y.mergeUpdates([base, Y.encodeStateAsUpdate(theirs.doc, Y.encodeStateVectorFromUpdate(base))])];
  const came = Y.encodeStateAsUpdate(mine.doc, Y.encodeStateVector(theirs.doc));
  const stands = next(2) ? 'mine' : 'theirs';
  let found;
  try { found = reconcile(a, b, came, stands); } catch (error) { note('they-are-brought-together', `${String(error)}; ${said}`); continue; }
  met += 1;
  const result = docOf(b, came, ...(found.change ? [found.change] : []));
  if (found.change) changed += 1;
  // Run together with the word beside it, a word is still there: see above.
  const there = [lines(result), found.wished ? lines(docOf(found.wished)) : []].flat().join(' ');
  const now = `${JSON.stringify(lines(result))}${found.wished ? `, beside: ${JSON.stringify(lines(docOf(found.wished)))}` : ''}; ${stands} stands; ${said}`;
  for (const [side, other] of [[mine, theirs], [theirs, mine]] as const) {
    for (const word of side.added) if (!there.includes(word) && !side.taken.has(word) && !other.taken.has(word) && !found.left) note('what-was-put-in-stands', `${word}: ${now}`);
    // Where the other one left that paragraph as it was. Who wrote there may have kept it.
    const left = lines(other.doc);
    for (const word of side.taken) {
      const paragraph = [0, 1, 2].map((at) => BEGIN.slice(at * 3, at * 3 + 3).join(' ')).find((line) => line.split(' ').includes(word));
      if (paragraph && left.includes(paragraph) && !mine.moved.size && !theirs.moved.size && wordsOf(result).includes(word)) note('what-was-taken-out-stays-out', `${word}: ${now}`);
    }
  }
}

// The store takes them in one after the other, as they come.
const db = openDatabase(':memory:');
const store = new Store(db);
const kept = (body: string) => db.query<{ state: Uint8Array }, [string]>('SELECT state FROM versions WHERE body = ?').all(body).map(({ state }) => docOf(new Uint8Array(inflateRawSync(state))));
let thrown = 0;
for (let run = 0; run < 1000; run += 1) {
  const { base, mine, theirs, said } = meeting();
  const body = `post-${run}`;
  store.apply({ id: crypto.randomUUID(), model: 'post', record: body, op: 'create', set: { title: body, slug: body, lang: 'en' }, at: new Date().toISOString() }, 'owner');
  store.write(body, base, 'owner');
  // Who came first stays the same or does not: each has a line of its own.
  for (const side of next(2) ? [mine, theirs] : [theirs, mine]) store.write(body, Y.encodeStateAsUpdate(side.doc, Y.encodeStateVectorFromUpdate(base)), 'owner', { line: side });
  const versions = kept(body);
  thrown += versions.length;
  const all = [store.doc(body), ...versions].flatMap(lines).join(' ');
  const now = `${JSON.stringify(lines(store.doc(body)))}, kept: ${JSON.stringify(versions.map(lines))}; ${said}`;
  for (const [side, other] of [[mine, theirs], [theirs, mine]] as const) {
    for (const word of side.added) if (!all.includes(word) && !side.taken.has(word) && !other.taken.has(word)) note('what-is-not-in-the-text-is-kept', `${word}: ${now}`);
  }
}

// Somebody types while a whole new text is written over the shared one, as an agent's is (text/src/yjs.ts).
const texts = new Texts([]);
const read = (doc: Doc) => readShared(textIn(doc), texts.schema);
const NAMES = ['north', 'south', 'east', 'west', 'centre'];
let over = 0;
for (let run = 0; run < 1000; run += 1) {
  const spare = ADDED.toSorted(() => next(3) - 1);
  // Each begins with a word that only it has, to be found by.
  const was = NAMES.slice(0, 3 + next(3)).map((name) => `${name} ${pick(BEGIN)} ${pick(BEGIN)}`);
  const server = new Y.Doc();
  server.clientID = 1;
  writeShared(textIn(server), texts.fromMarkdown(was.join('\n\n')));
  const person = docOf(Y.encodeStateAsUpdate(server));
  person.clientID = 2;
  const at = next(was.length);
  const typed = spare.pop()!;
  const text = textOf(person, at);
  text.insert(text.length, ` ${typed}`);
  // The agent leaves the paragraph that is typed in alone, and does what it likes with the others.
  const now = was.map((line, index) => (index === at ? [line] : pick([[line], [line], [`${line} ${spare.pop()}`], [`## ${line}`], [], [line, `${spare.pop()} ${spare.pop()}`], [`- ${line}`], [line.replace(/ \w+$/u, ` ${spare.pop()}`)]]))).flat();
  const node = texts.fromMarkdown(now.join('\n\n'));
  const said = `${JSON.stringify(was)} made ${JSON.stringify(now)} while ${typed} was typed into the ${at + 1}. paragraph`;
  writeShared(textIn(server), node);
  over += 1;
  if (!read(server).eq(node)) note('it-says-what-was-written', `${read(server).toString()}; ${said}`);
  if (writeShared(textIn(server), node) !== null) note('nothing-is-written-twice', said);
  Y.applyUpdate(server, Y.encodeStateAsUpdate(person, Y.encodeStateVector(server)));
  const blocks: string[] = [];
  read(server).descendants((block) => { if (block.isTextblock) blocks.push(block.textContent); return !block.isTextblock; });
  if (!blocks.includes(`${was[at]} ${typed}`)) note('what-is-typed-meanwhile-stays-where-it-was', `${JSON.stringify(blocks)}; ${said}`);
}

console.log(`${met} brought together, ${changed} with a change on top; 1000 taken in, ${thrown} states kept, ${over} written over; ${broke.size} rules broken`);
for (const [rule, said] of broke) console.log(`${rule}: ${said.slice(0, 900)}`);
process.exit(broke.size || !met || !changed || !thrown || !over ? 1 : 0);
