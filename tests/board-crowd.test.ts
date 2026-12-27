// Many lines into one board at once, over the real socket to the real server.
// All end with the same board, nothing that anybody did last is missing, and
// moving one thing at once is no loss that the text is put by for.

import { afterEach, expect, test } from 'bun:test';
import * as Y from 'yjs';

import { BLOCKS, BODY, readBodies, writeBody } from '#core/shared/protocol.ts';
import { joinLive, liveName, readLive } from '#widgets/board-live.ts';
import { Place, until } from './fakes.ts';

const stops: (() => void)[] = [];
afterEach(() => { for (const stop of stops.splice(0)) stop(); });

const [MANY, ROUNDS, SHARED] = [40, 8, 3];
const POST = 'post-board';
const NAME = liveName('b');

/** A line with its copy of the post, which speaks as a browser does. */
async function join(at: Place) {
  const socket = new WebSocket(`${at.origin.replace('http', 'ws')}/sync`, { headers: { cookie: at.cookie, origin: at.origin } } as never);
  socket.binaryType = 'arraybuffer';
  const doc = new Y.Doc();
  const state = { sent: 0, acked: 0, answered: false };
  stops.push(() => socket.close());
  socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
    if (typeof data === 'string') {
      // The last of what is said at the start.
      if (data.startsWith('{"type":"trash"')) {
        socket.send(JSON.stringify({ type: 'here', body: POST }));
        socket.send(writeBody({ kind: BODY.ask, body: POST, data: Y.encodeStateVector(doc) }));
      }
      return;
    }
    for (const frame of readBodies(new Uint8Array(data))) {
      if (frame.kind === BODY.ack) state.acked = Math.max(state.acked, frame.number);
      else if (frame.kind === BODY.answer || frame.kind === BODY.update) {
        Y.applyUpdate(doc, frame.data, 'theirs');
        state.answered ||= frame.kind === BODY.answer;
      }
    }
  };
  socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', sync: 0, db: '', blocks: BLOCKS, many: true }));
  await until(() => state.answered, 'the post');
  doc.on('update', (data: Uint8Array, origin: unknown) => { if (origin !== 'theirs') socket.send(writeBody({ kind: BODY.update, body: POST, number: state.sent += 1, data })); });
  return { doc, state, move: (id: string, x: number, y: number) => doc.transact(() => { doc.getMap(NAME).set(`${id}\u001fx`, x); doc.getMap(NAME).set(`${id}\u001fy`, y); }) };
}

test('many who change one board at once all end with the same, and nothing is lost', async () => {
  const at = await new Place().start();
  stops.push(() => at.stop());
  at.store.apply({ id: crypto.randomUUID(), model: 'post', record: POST, op: 'create', set: { title: 'Board' }, at: new Date().toISOString() }, 'owner');
  const items = Array.from({ length: MANY + SHARED }, (_, n) => ({ id: `i${n}`, kind: 'card', x: n * 10, y: 0, w: 240, h: 80, text: `Card ${n}` }));
  const seed = new Y.Doc();
  seed.transact(() => joinLive(seed.getMap(NAME), JSON.stringify({ board: 1, items })));
  at.store.write(POST, Y.encodeStateAsUpdate(seed), 'owner');

  const all = await Promise.all(Array.from({ length: MANY }, () => join(at)));
  for (let round = 1; round <= ROUNDS; round += 1) {
    // Everybody before anybody has heard of the others: each drags a thing of their own, and all the same few.
    for (const [n, one] of all.entries()) {
      one.move(`i${n}`, n, round);
      one.move(`i${MANY + (n % SHARED)}`, n, round);
    }
    // And each writes on a thing of their own, once.
    if (round === 2) for (const [n, one] of all.entries()) one.doc.getMap(NAME).set(`i${n}\u001ftext`, `written by ${n}`);
    await Bun.sleep(5);
  }

  const board = (doc: Y.Doc) => JSON.stringify(readLive(doc.getMap(NAME)));
  const there = () => board(at.store.doc(POST));
  await until(() => all.every(({ state }) => state.acked === state.sent), 'all of it to be put by', 10_000);
  const end = there();
  await until(() => all.every(({ doc }) => board(doc) === end), 'all to have the same', 10_000);

  const things = new Map((JSON.parse(end) as { items: { id: string; x: number; y: number; text: string }[] }).items.map((item) => [item.id, item]));
  expect(things.size).toBe(MANY + SHARED);
  for (let n = 0; n < MANY; n += 1) expect(things.get(`i${n}`)).toMatchObject({ x: n, y: ROUNDS, text: `written by ${n}` });
  // Of the shared ones, whichever was last: somebody's last move, whole.
  for (let n = MANY; n < MANY + SHARED; n += 1) expect(things.get(`i${n}`)).toMatchObject({ y: ROUNDS });
  // One from before they began. Before, there was one for nearly every move that met another.
  expect(at.store.versions(POST).length).toBeLessThanOrEqual(1);
}, 30_000);
