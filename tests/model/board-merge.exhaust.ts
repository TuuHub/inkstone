// Two changed one board, each with their own copy of its code: `mergeBoards` (widgets/board.ts),
// for every pair of changes out of a list, one or two of them on each side, and for a few that make
// more than a board or a thing on it holds. And a row that is
// dragged, `moved` (widgets/board-rows.ts), for every text of up to four lines out of a few.
const root = process.env.ROOT ?? new URL('../..', import.meta.url).pathname;
const { boardCode, boardFrom, mergeBoards, patchBoard } = await import(`${root}/packages/widgets/src/board.ts`) as typeof import('#widgets/board.ts');
const { moved, rowsOf } = await import(`${root}/packages/widgets/src/board-rows.ts`) as typeof import('#widgets/board-rows.ts');
type Board = ReturnType<typeof boardFrom>;
type Item = Board['items'][number] & Record<string, unknown>;

const broke = new Map<string, string>();
const note = (rule: string, said: () => string) => { if (!broke.has(rule)) broke.set(rule, said()); };

// --- Two who changed one board ---------------------------------------------------------------------

const base = boardFrom(JSON.stringify({ board: 1, items: [
  { id: 'a', kind: 'card', x: 0, y: 0, text: 'one' }, { id: 'b', kind: 'card', x: 300, y: 0, text: 'two' }, { id: 'c', kind: 'note', x: 600, y: 0, text: 'three' },
  { id: 'l', kind: 'line', from: 'a', to: 'b' },
] }));
const set = (id: string, more: object) => (items: Item[]) => items.map((item) => (item.id === id ? { ...item, ...more } as Item : item));
const without = (id: string) => (items: Item[]) => items.filter((item) => item.id !== id);
const CHANGES: Record<string, (items: Item[], who: string) => Item[]> = {
  nothing: (items) => items,
  'moves a': (items, who) => set('a', { x: who === 'mine' ? 10 : 20 })(items),
  'sizes a': set('a', { w: 500 }),
  'colours b': set('b', { tone: 'red' }),
  'writes in a': (items, who) => set('a', { text: `one ${who}` })(items),
  'writes in b': (items, who) => set('b', { text: `${who} two` })(items),
  'writes on the line': (items, who) => set('l', { text: who })(items),
  'takes a': without('a'), 'takes b': without('b'), 'takes c': without('c'), 'takes the line': without('l'),
  'puts one in': (items, who) => [...items, { id: `n-${who}`, kind: 'card', x: 0, y: 300, w: 240, h: 96, text: who } as Item],
  'joins b and c': (items, who) => [...items, { id: `m-${who}`, kind: 'line', from: 'b', to: 'c' } as Item],
  'puts a on top': (items) => [...without('a')(items), ...items.filter(({ id }) => id === 'a')],
};
const names = Object.keys(CHANGES);
const made = (who: string) => names.flatMap((one, at) => names.filter((_, index) => index !== at || !index).map((other): [string, Board] => [`${one}, ${other}`, boardFrom(boardCode({ board: 1, items: CHANGES[other]!(CHANGES[one]!(base.items as Item[], who), who) }))]));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const of = ({ items }: Board, id: string) => items.find((item) => item.id === id) as Item | undefined;
let pairs = 0;
for (const [does, mine] of made('mine')) {
  if (!same(mergeBoards(base, mine, base), mine) && boardCode(mergeBoards(base, mine, base)) !== boardCode(mine)) note('where-one-did-nothing-the-other-stands', () => does);
  for (const [do_, theirs] of made('theirs')) {
    pairs += 1;
    const said = () => `mine ${does}; theirs ${do_}`;
    const both = mergeBoards(base, mine, theirs);
    const code = boardCode(both);
    try { if (boardCode(boardFrom(code)) !== code) note('what-comes-of-it-is-a-board', said); } catch { note('what-comes-of-it-is-a-board', said); }
    const there = new Set(both.items.filter(({ kind }) => kind !== 'line').map(({ id }) => id));
    for (const item of both.items as Item[]) if (item.kind === 'line' && !(there.has(item.from as string) && there.has(item.to as string))) note('no-line-leads-nowhere', said);
    for (const id of ['a', 'b', 'c', 'l']) {
      const [was, my, their, now] = [of(base, id), of(mine, id), of(theirs, id), of(both, id)];
      // Taken away by one and left alone by the other, it is gone. A line may stay with what it joins.
      if (id !== 'l' && !my && same(their, was) && now) note('what-is-taken-is-gone', said);
      if (id !== 'l' && !their && same(my, was) && now) note('what-is-taken-is-gone', said);
      if (!my || !their) { if (my && !same(my, was) && !now) note('what-one-changed-stays', said); continue; }
      if (!now) { if (id !== 'l') note('what-one-changed-stays', said); continue; }
      for (const key of ['x', 'w', 'tone']) {
        const [before, mine_, theirs_] = [was![key], my[key], their[key]];
        if (now[key] !== (mine_ === before ? theirs_ : mine_)) note('what-one-changed-stays', () => `${said()}: ${id}.${key}`);
      }
      for (const [side, item] of [['mine', my], ['theirs', their]] as const) if (String(item.text ?? '').includes(side) && !String(now.text ?? '').includes(side)) note('no-words-are-dropped', () => `${said()}: ${String(now.text)}`);
    }
    // Words written on a line outlast its ends. Taken away by me with both ends left, it is gone as I took it.
    const written = both.items.map((item) => item.text ?? '').join('\n');
    for (const [side, who] of [[mine, 'mine'], [theirs, 'theirs']] as const) {
      if (!String(of(side, 'l')?.text ?? '').includes(who)) continue;
      if (who === 'theirs' && !of(mine, 'l') && of(mine, 'a') && of(mine, 'b')) continue;
      if (!written.includes(who)) note('no-words-are-dropped', () => `${said()}: on the line, ${who}`);
    }
    for (const side of [mine, theirs]) for (const { id } of side.items) if (/^[n]-/u.test(id) && !of(both, id)) note('what-one-put-in-is-there', said);
  }
}

// --- A kind of one's own, whose definition one of them takes away ------------------------------------

const priced = { price: { html: '<b>{title}</b>' } };
const bare = boardFrom(JSON.stringify({ board: 1, parts: priced, items: [] }));
const dropped = boardFrom(JSON.stringify({ board: 1, items: [] }));
const added = boardFrom(JSON.stringify({ board: 1, parts: priced, items: [{ id: 'p', kind: 'price', x: 0, y: 0, text: 'Tea' }] }));
for (const [does, mine, theirs] of [['I put one in, they take the definition away', added, dropped], ['they put one in, I take the definition away', dropped, added]] as const) {
  try { if (!of(boardFrom(boardCode(mergeBoards(bare, mine, theirs))), 'p')) note('what-one-put-in-is-there', () => does); } catch (error) { note('what-comes-of-it-is-a-board', () => `${does}: ${String(error)}`); }
}
// Where nothing is of that kind, it goes.
if (mergeBoards(bare, bare, dropped).parts) note('what-is-taken-is-gone', () => 'a definition that nothing is of');

// --- More than a board, or a thing on it, holds ----------------------------------------------------

const card = (id: string, more: object = {}) => ({ id, kind: 'card', x: 0, y: 0, ...more });
const code = (id: string) => ({ id, kind: 'html', x: 0, y: 0, code: '<p>x</p>' });
const boardOf = (items: object[]) => boardFrom(JSON.stringify({ board: 1, items }));
const some = boardOf([card('a', { text: 'was' })]);
for (const [mineText, theirText] of [['m'.repeat(6000), 't'.repeat(6000)], [`${'m\n'.repeat(3000)}`, `${'t\n'.repeat(3000)}`], ['m'.repeat(10_000), '\u{1F600}'.repeat(5000)]] as const) {
  const said = () => `words of ${mineText.length} and ${theirText.length}`;
  try {
    const both = mergeBoards(some, boardOf([card('a', { text: mineText })]), boardOf([card('a', { text: theirText, x: 40 })]));
    const all = both.items.map((item) => item.text ?? '').join('\n').replaceAll('\n', '');
    if (!all.includes(mineText.replaceAll('\n', '')) || !all.includes(theirText.replaceAll('\n', ''))) note('no-words-are-dropped', said);
    if ((both.items[0] as { x: number }).x !== 40) note('what-one-changed-stays', said);
    boardFrom(boardCode(both));
  } catch (error) { note('what-comes-of-it-is-a-board', () => `${said()}: ${String(error)}`); }
}
const pages = Array.from({ length: 49 }, (_, index) => code(`h${index}`));
for (const [full, one, other] of [[boardOf(pages), boardOf([...pages, code('mine')]), boardOf([...pages, code('theirs')])]] as const) {
  try {
    const both = mergeBoards(full, one, other);
    if (!of(both, 'mine') || !of(both, 'theirs')) note('what-one-put-in-is-there', () => 'over the most html items');
    // And it can still be changed, and brought back under.
    boardFrom(boardCode(patchBoard(both, JSON.stringify({ board: 1, items: [{ id: 'mine', gone: true }] }))));
    mergeBoards(full, both, full);
  } catch (error) { note('what-comes-of-it-is-a-board', () => `over the most html items: ${String(error)}`); }
}

// --- A row that is dragged -------------------------------------------------------------------------

const LINES = ['', 'a', 'b', '[ ] c', '- [x] d', '  '];
const texts = ['', ...LINES];
for (let from = 0, length = 1; length < 4; length += 1) { const until = texts.length; for (; from < until; from += 1) for (const line of LINES) texts.push(`${texts[from]}\n${line}`); }
const every = [...new Set(texts)];
/** The rows as they are drawn: the words alone, since a box may be put before one. */
const rows = (kind: string, text: string) => { const lines = text.split('\n'); return rowsOf(kind, text).map((at) => lines[at]!.replace(/^\s*(?:[-*+]\s+)?\[[ xX]?\]\s*/u, '').trim()); };
const spliced = (text: string, all: { at: number; gone: number; put: string }[]) => all.reduce((now, { at, gone, put }) => now.slice(0, at) + put + now.slice(at + gone), text);
let drags = 0;
for (const kind of ['kanban', 'list', 'checklist']) {
  for (const text of every) {
    const had = rows(kind, text);
    for (let row = 0; row < had.length; row += 1) {
      for (let to = 0; to <= had.length; to += 1) {
        drags += 1;
        const done = moved(kind, { text, row }, { text, row: to }, true);
        const now = done ? rows(kind, spliced(spliced(text, done.from), done.to)) : had;
        const want = had.toSpliced(row, 1).toSpliced(to > row ? to - 1 : to, 0, had[row]!);
        if (!same(now, want)) note('a-row-goes-where-it-is-put', () => `${kind} ${JSON.stringify(text)}: ${row} before ${to} gives ${JSON.stringify(now)}`);
      }
      for (const other of ['', 'T', 'T\nx', '[ ] x', '[x] x\ny', 'T\n\nx']) {
        const there = rows(kind, other);
        for (let to = 0; to <= there.length; to += 1) {
          drags += 1;
          const done = moved(kind, { text, row }, { text: other, row: to }, false)!;
          const [left, right] = [rows(kind, spliced(text, done.from)), rows(kind, spliced(other, done.to))];
          if (!same(left, had.toSpliced(row, 1)) || !same(right, there.toSpliced(to, 0, had[row]!))) note('a-row-goes-to-another-thing', () => `${kind} ${JSON.stringify(text)} row ${row} into ${JSON.stringify(other)} before ${to} gives ${JSON.stringify([left, right])}`);
        }
      }
    }
  }
}

console.log(`${pairs} pairs of changes, ${drags} drags; ${broke.size} rules broken`);
for (const [rule, said] of broke) console.log(`${rule}: ${said}`);
process.exit(broke.size ? 1 : 0);
