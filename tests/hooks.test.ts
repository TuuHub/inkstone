// An agent's address is told once, and tried again as long as that is worth it.
// What goes over the line, and that it says it wants to, is in server.test.ts.

import { expect, test } from 'bun:test';

import { Hooks, type Hook, type Send } from '#core/server/hooks.ts';
import { openDatabase } from '#core/server/machine.ts';

const HOOK: Hook = { id: 'sub_one', agent: 'wren', name: 'comment.created', wanted: {}, url: 'https://ears.example/one', secret: `whsec_${'A'.repeat(32)}`, told: 0 };

async function until(is: () => unknown): Promise<void> {
  const end = Date.now() + 4000;
  while (!is()) {
    if (Date.now() > end) throw new Error('It never came to that.');
    await Bun.sleep(1);
  }
}

/** A hook with `things` to hear of, and an address that answers when it is told to. */
function place(waits = [1, 1]) {
  const db = openDatabase(':memory:');
  const calls: { name: string; answer: (status: number) => void }[] = [];
  const reached: number[] = [];
  const send: Send = (_url, headers, body) => {
    if ((JSON.parse(body) as { type?: string }).type) return Promise.resolve({ status: 200, text: body });
    return new Promise((resolve) => { calls.push({ name: headers['webhook-id']!, answer: (status) => resolve({ status, text: '' }) }); });
  };
  const it = {
    db,
    calls,
    reached,
    things: 0,
    told: () => (db.query('SELECT told FROM hooks').get() as { told: number } | null)?.told,
    start: () => new Hooks(db, ({ told }) => (told < it.things ? { event: { eventId: `evt_${told + 1}` }, at: told + 1 } : { event: null, at: it.things }), (_hook, at) => { reached.push(at); }, () => undefined, send, waits),
    async answer(n: number, status: number) {
      await until(() => calls.length >= n);
      calls[n - 1]!.answer(status);
    },
  };
  return it;
}

test('one that was not through when the server stopped is told again, under the same name, and then no more', async () => {
  const at = place();
  await at.start().add(HOOK, undefined);
  at.things = 1;
  at.start().wake();
  await until(() => at.calls.length === 1);
  // It stops with the call under way, and comes back.
  const back = at.start();
  back.wake();
  await at.answer(2, 204);
  await until(() => !back.going);
  expect(at.calls[1]!.name).toBe(at.calls[0]!.name);
  expect([at.told(), at.reached]).toEqual([1, [1]]);
  back.wake();
  await until(() => !back.going);
  expect(at.calls).toHaveLength(2);
});

test('one that does not want it is not asked again, and hears of the next', async () => {
  const at = place();
  const hooks = at.start();
  await hooks.add(HOOK, undefined);
  at.things = 2;
  hooks.wake();
  await at.answer(1, 410);
  await at.answer(2, 200);
  await until(() => !hooks.going);
  expect([at.calls.length, at.told(), at.reached]).toEqual([2, 2, [2]]);
});

test('one that is given up between two tries is not tried again', async () => {
  const at = place([60_000]);
  const hooks = at.start();
  await hooks.add(HOOK, undefined);
  at.things = 1;
  hooks.wake();
  await at.answer(1, 500);
  await until(() => !hooks.works(HOOK.id));
  expect(hooks.remove(HOOK.id)).toBe(true);
  await until(() => !hooks.going);
  expect(at.calls).toHaveLength(1);
});

test('one whose time is up is told nothing and is gone', async () => {
  const at = place();
  const hooks = at.start();
  await hooks.add(HOOK, undefined);
  at.db.query('UPDATE hooks SET expires_at = ?').run(Date.now() - 1);
  at.things = 1;
  hooks.wake();
  await until(() => !hooks.going);
  expect([at.calls.length, at.db.query('SELECT * FROM hooks').all()]).toEqual([0, []]);
});

// Given up and asked for anew while a call is still under way, the old call
// writes down how far it had come over where the new one begins. The new one
// should hear only of what happens after it began.
test.failing('one that is asked for anew while a call is under way hears nothing from before', async () => {
  const at = place();
  const hooks = at.start();
  await hooks.add(HOOK, undefined);
  at.things = 3;
  hooks.wake();
  await until(() => at.calls.length === 1);
  hooks.remove(HOOK.id);
  await hooks.add({ ...HOOK, told: 3 }, undefined);
  await at.answer(1, 200);
  await Bun.sleep(20);
  expect(at.calls).toHaveLength(1);
});
