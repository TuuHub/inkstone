// A line comes back. A change to this text can arrive in the first answer,
// or be told on its own before that. The line can go again between the
// two halves of a replacement. Try both ways of putting letters by.
// Covers: the two devices and the server agree. Where both changed the same
// words, what gave way can be read in the margin. Two different changes stay.
// Not here: a tab that goes away while this happens (apart.test.ts).

import { rmSync } from 'node:fs';

import { Browser, line, Place, settled, swap, until, words, write } from '../fakes.ts';

const first = 'The rain fell on the roof all night.';
const wrong = new Set<string>();
let pairs = 0;
(Place as unknown as { next: number }).next = 10_000 + (process.pid % 2000) * 10;
for (const counted of [false, true]) {
  const at = await new Place().start({ counted });
  const mine = new Browser(at);
  const a = await mine.open();
  const b = await new Browser(at).open();
  try {
    const { remarks } = at.up!.app;
    let compared = 0;
    const together = remarks.bringTogether.bind(remarks);
    remarks.bringTogether = (...args: unknown[]) => { compared += 1; return together(...args); };
    await settled(a, b);
    for (const early of [false, true]) for (const same of [true, false]) for (const how of (early ? ['one', 'put', 'cut', 'again', 'more', 'follow', 'between', 'twice', 'lose it', 'after put', 'after cut', 'late deletion', 'extend', 'local', 'correct'] : ['one'])) {
      const id = a.sync.createPost({ title: 'Rain' });
      const doc = await a.text(id);
      // Deletions they already have in common come again in an answer.
      if (how === 'one') write(doc, first);
      else {
        write(doc, first.replace('rain', 'snow'));
        swap('snow', 'rain')(doc);
      }
      const between = how === 'after put' || how === 'after cut';
      const follows = how === 'follow' || how === 'lose it' || between;
      const more = how === 'more' || follows || how === 'twice';
      const lost = how === 'again' || how === 'lose it';
      if (more) write(doc, 'A boat crossed the lake.');
      a.sync.hurry();
      await settled(a, b);
      await until(() => b.sync.posts.some((post) => post.id === id));
      const far = await b.text(id);
      await until(() => words(far) === words(doc));
      compared = 0;
      mine.goOffline();
      await until(() => a.sync.status === 'offline');
      if (more) swap('boat', 'steamer', 1)(doc);
      else swap('on the roof', 'over the harbour')(doc);
      const [was, now] = same ? ['on the roof', 'against the window'] as const : ['all night', 'until noon'] as const;
      if (how === 'late deletion') {
        line(far, 0).delete(first.indexOf(was), was.length);
        b.sync.hurry();
        await settled(b);
      }
      const inside = a.sync as unknown as {
        ask(body: string, text: unknown): void;
        meta: Map<string, { before?: Uint8Array }>;
        texts: Map<string, { first?: unknown }>;
      };
      const { ask } = inside;
      let later: (() => void) | undefined;
      if (early) {
        inside.ask = (body, text) => {
          if (body === id) later = () => ask.call(inside, body, text);
          else ask.call(inside, body, text);
        };
        mine.goOnline();
        await until(() => later, 'the question');
      }
      if (more) {
        swap('lake', 'river', 1)(far);
        b.sync.hurry();
        await settled(b);
        await until(() => words(doc).endsWith('river.'));
        // These letters lean on some that have just come in.
        if (follows && !between) line(doc, 1).insert('A steamer crossed the river'.length, 'side');
        swap('on the roof', 'over the harbour')(doc);
        if (lost) {
          mine.goOffline();
          await until(() => a.sync.status === 'offline');
        }
      }
      if (how === 'one' || (more && how !== 'twice' && !between)) swap(was, now)(far);
      else {
        const row = line(far, 0);
        const start = first.indexOf(was);
        const put = () => row.insert(start, now);
        const putFirst = how !== 'cut' && how !== 'after cut';
        const cut = () => row.delete(start + (putFirst ? now.length : 0), was.length);
        if (putFirst) put(); else cut();
        b.sync.hurry();
        await settled(b);
        if (between) {
          if (putFirst) await until(() => words(doc).includes(now));
          line(doc, 1).insert('A steamer crossed the river'.length, 'side');
          swap('harbour', 'pier')(doc);
        }
        if (how === 'between' || how === 'twice') {
          await until(() => words(doc).includes(now));
          swap('harbour', 'pier')(doc);
        }
        if (how === 'again') {
          await until(() => words(doc).includes(now));
          mine.goOffline();
          await until(() => a.sync.status === 'offline');
        }
        if (how === 'local') {
          await until(() => words(doc).includes(now));
          line(doc, 0).insert(words(doc).indexOf('harbour') + 'harbour'.length, 'side');
        }
        if (how === 'correct') {
          await until(() => words(doc).includes(now));
          swap(same ? 'window' : 'noon', same ? 'door' : 'dawn')(doc);
        }
        if (how === 'extend') {
          await until(() => words(doc).includes(now));
          line(doc, 0).insert(words(doc).indexOf(now) + now.length, same ? 'pane' : 'time');
        }
        if (how !== 'late deletion') {
          if (putFirst) cut(); else put();
        }
      }
      b.sync.hurry();
      await settled(b);
      // A second connection must start from the saved wording even if the next answer
      // would happen to recover it from the previous connection's temporary copy.
      if (lost && (inside.texts.get(id)?.first || !inside.meta.get(id)?.before)) wrong.add('snapshot-not-restored');
      inside.ask = ask;
      if (early && !lost) later!();
      else mine.goOnline();
      await settled(a, b);
      const saved = at.text(id);
      await until(() => words(doc) === saved && words(far) === saved);
      const lines = saved.split('|');
      if (lines.length !== (more ? 2 : 1)) wrong.add('one-change-lost');
      const [text, last] = lines;
      if (more && last !== (follows ? 'A steamer crossed the riverside.' : 'A steamer crossed the river.')) wrong.add('later-letters-lost');
      const beside = at.store.by('remark', 'body', id).filter(({ edit, closed }: any) => edit && !closed);
      const ours = how === 'local' ? 'over the harbourside' : between || how === 'between' || how === 'twice' ? 'over the pier' : 'over the harbour';
      if (same) {
        const theirs = how === 'correct' ? 'against the door' : how === 'extend' ? 'against the windowpane' : 'against the window';
        const one = first.replace('on the roof', ours);
        if (text !== one && text !== first.replace('on the roof', theirs)) wrong.add(more ? 'later-words-run-together' : 'words-run-together');
        if (beside.length !== 1 || beside[0].edit.content[0]?.text !== (text === one ? theirs : ours)) wrong.add('missing-alternative');
      } else if (text !== `The rain fell ${ours} until ${how === 'correct' ? 'dawn' : how === 'extend' ? 'noontime' : 'noon'}.` || beside.length) wrong.add('one-change-lost');
      // A deletion first delivered in the answer changes the document when the edits are separate.
      if (early && !lost && !same && compared !== Number(how === 'late deletion')) wrong.add('unneeded-comparison');
      pairs += 1;
    }
  } finally { a.kill(); b.kill(); at.stop(); rmSync(at.folder, { recursive: true, force: true }); }
}
console.log(`${pairs} pairs of changes, ${wrong.size} wrong`, [...wrong]);
process.exit(wrong.size ? 1 : 0);
