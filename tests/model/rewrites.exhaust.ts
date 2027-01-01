// Two devices start with one sentence. They rewrite the same words, a part
// of one another's words, or different ones. Try either order, with or
// without writing to disk in batches.
// Covers: each device sees the same text as the server. One wording in the
// text and one in the margin, by the right person even if somebody else
// wrote in between. Where both fit nobody compares the whole text.
// Not here: somebody going away before the server answers (apart.test.ts).

import { setSystemTime } from 'bun:test';
import { rmSync } from 'node:fs';

import { BODY } from '#core/shared/protocol.ts';
import { add, Browser, line, Place, settled, swap, until, words, write } from '../fakes.ts';

const wrong = new Set<string>();
const first = 'The rain fell on the roof all night.';
const one = 'over the harbour';
let pairs = 0;
(Place as unknown as { next: number }).next = 10_000 + (process.pid % 2000) * 10;
for (const counted of [false, true]) {
  const at = await new Place().start({ counted });
  const browsers = [new Browser(at), new Browser(at), new Browser(at, await at.invite({ may: 'write' }))] as const;
  const [a, b, c] = [await browsers[0].open(), await browsers[1].open(), await browsers[2].open()];
  try {
    const { app } = at.up!;
    const { remarks, hear } = app;
    if (counted) app.keepTime = async () => {};
    let came = 0;
    let wait = false;
    const held: (() => void)[] = [];
    app.hear = (from: unknown, data: string | Uint8Array) => {
      const writing = typeof data !== 'string' && data[0] === BODY.update;
      if (writing && wait) { const frame = data.slice(); held.push(() => hear(from, frame)); return; }
      hear(from, data);
      if (writing) came += 1;
    };
    let compared = 0;
    const together = remarks.bringTogether.bind(remarks);
    remarks.bringTogether = (...args: unknown[]) => { compared += 1; return together(...args); };
    await settled(a, b, c);
    for (const which of ['successive', 'different', 'both']) {
      const id = a.sync.createPost({ title: 'Rain' });
      const doc = await a.text(id);
      write(doc, first);
      write(doc, 'A boat crossed the lake.');
      a.sync.hurry();
      await settled(a, b, c);
      const far = await b.text(id);
      const third = await c.text(id);
      await until(() => words(far) === words(doc) && words(third) === words(doc));
      const done = a.sync.compose(id);
      const now = Date.now();
      setSystemTime(now - (which === 'both' ? 5000 : 20000));
      swap('on the roof', one)(doc);
      if (which !== 'successive') swap('lake', 'sea', 1)(doc);
      setSystemTime(now - 30000);
      swap('on the roof', 'against the window')(far);
      setSystemTime();
      b.sync.hurry();
      await until(() => words(third).includes('window'));
      setSystemTime(now - 10000);
      if (which === 'successive') swap('against the window', 'under the bridge')(third);
      else swap('lake', 'river', 1)(third);
      setSystemTime();
      c.sync.hurry();
      await settled(b, c);
      done();
      a.sync.hurry();
      await settled(a, b, c);
      const text = at.text(id);
      await until(() => [doc, far, third].every((d) => words(d) === text));
      const beside = at.store.by('remark', 'body', id).filter(({ edit, closed }: any) => edit && !closed);
      const wanted = which === 'successive' ? 'under the bridge' : one;
      const water = which === 'successive' ? 'lake' : which === 'both' ? 'sea' : 'river';
      if (text !== first.replace('on the roof', wanted) + `|A boat crossed the ${water}.`) wrong.add('wrong-time');
      const notes = new Map(beside.map(({ edit, by }: any) => [edit.content[0]?.text, by]));
      if (notes.get(which === 'successive' ? one : 'against the window') !== 'owner'
        || (which === 'both' && notes.get('river') !== browsers[2].person!.id)
        || (which === 'different' && notes.get('sea') !== 'owner')) wrong.add('wrong-author');
      pairs += 1;
    }
    for (const order of [[a, b], [b, a]]) for (const which of ['same', 'part', 'apart', 'split', 'more', 'between', 'again', 'later']) {
      const id = a.sync.createPost({ title: 'Rain' });
      const doc = await a.text(id);
      const back = which === 'again';
      const later = which === 'later';
      write(doc, back ? first.replace('rain', 'snow') : first);
      if (back) swap('snow', 'rain')(doc);
      if (back || which === 'between') write(doc, 'A boat crossed the lake.');
      a.sync.hurry();
      await settled(a, b);
      await until(() => b.sync.posts.some((post) => post.id === id));
      const far = await b.text(id);
      const { texts } = b.sync as unknown as { texts: Map<string, { level: boolean }> };
      await until(() => words(far) === words(doc) && texts.get(id)?.level, 'both to have heard from the server');
      const two = which === 'part' ? 'on the stairs' : 'against the window';
      compared = 0;
      const third = back || which === 'between' ? await c.text(id) : null;
      if (third) await until(() => words(third) === words(doc));
      if (back) {
        await settled(a, b, c);
        for (const browser of browsers) browser.goOffline();
        await until(() => [a, b, c].every((tab) => tab.sync.status === 'offline'));
      }
      const send = back ? [c, ...order] : third ? [order[0]!, c, order[1]!] : order;
      const done = back ? [] : send.map(({ sync }) => sync.compose(id));
      if (which === 'more') {
        add('The', ' cold')(doc);
        add('all night', ' and day')(far);
      }
      if (which === 'split') {
        for (const [where, how] of [[doc, one], [far, two]] as const) {
          const start = first.indexOf('on the roof');
          line(where, 0).delete(start, 'on the roof'.length);
          line(where, 0).insert(start, how);
        }
      } else {
        const now = Date.now();
        if (later) setSystemTime(now - 20_000);
        swap('on the roof', one)(doc);
        if (later) setSystemTime(now - 10_000);
        if (which === 'apart') swap('all night', 'until noon')(far);
        else if (which === 'part') swap('the roof', 'the stairs')(far);
        else swap('on the roof', two)(far);
        if (later) setSystemTime();
      }
      if (third) swap('boat', 'ferry', 1)(third);
      if (back) {
        // All three hear the answer before anyone sends their wording.
        wait = true;
        for (const tab of send) {
          const n = held.length;
          browsers.find((browser) => browser.tabs.has(tab))!.goOnline();
          await until(() => held.length > n, 'what is sent after the answer');
        }
        wait = false;
        for (const give of held.splice(0)) give();
      }
      for (const finish of done) {
        const had = came;
        finish();
        await until(() => came > had, 'one change to reach the server');
        if (later && finish === done[0]) {
          // A few more letters while the first wording is waiting for the disk.
          const again = send[0]!.sync.compose(id);
          add('The', ' cold')(send[0] === a ? doc : far);
          again();
          await until(() => came > had + 1, 'a few more letters');
        }
      }
      for (const tab of send) tab.sync.hurry();
      await settled(...send);
      const text = at.text(id);
      await until(() => words(doc) === text && words(far) === text && (!third || words(third) === text));
      const beside = at.store.by('remark', 'body', id).filter(({ edit, closed }: any) => edit && !closed);
      if (which === 'apart') {
        if (text !== 'The rain fell over the harbour until noon.' || beside.length) wrong.add('one-change-lost');
        if (compared) wrong.add('unneeded-comparison');
      } else {
        const both = later ? first.replace('The', 'The cold') : which === 'more' ? 'The cold rain fell on the roof all night and day.' : third ? first + '|A ferry crossed the lake.' : first;
        const mine = both.replace('on the roof', one);
        if (text !== mine && text !== both.replace('on the roof', two)) wrong.add('words-run-together');
        if (beside.length !== 1 || beside[0].edit.content[0]?.text !== (text === mine ? two : one)) wrong.add('missing-alternative');
        if (third && beside[0]?.by !== 'owner') wrong.add('wrong-author');
        if (later && text === mine) wrong.add('wrong-time');
        if (back && compared !== 1) wrong.add('old-deletion');
      }
      pairs += 1;
    }
  } finally { a.kill(); b.kill(); c.kill(); at.stop(); rmSync(at.folder, { recursive: true, force: true }); }
}
console.log(`${pairs} pairs of changes, ${wrong.size} wrong`, [...wrong]);
process.exit(wrong.size ? 1 : 0);
