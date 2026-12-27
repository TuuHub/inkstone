// The far end of a shared link (guest.ts), with a server of its own making: the
// guest says things, changes and takes back what they said and sends again what
// did not go; the server takes it, takes it and its answer is lost, is not
// reached, says to wait, or will not have it; the owner writes in the note.
//
// Covers: what the guest said is on their screen until they take it back or the
// server says it cannot be; it is there once; what they took back stays away,
// also when they send again; the text is the one the server last gave.
// Bounds: journeys of twelve steps.
// Not here: answers that arrive in another order than they were asked, and
// changing or taking back what has not arrived: that is not heard of by the one
// who sends it, and can go wrong today. The server itself (guests.ts).

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { api, Refused } from '../../src/client/api.ts';
import { GuestRoom } from '../../src/client/guest.ts';

type How = 'ok' | 'lost' | 'broke' | 'pace' | 'bad';
type Act =
  | { op: 'say' | 'retry' | 'edit' | 'remove' | 'look' | 'write' }
  | { op: 'answer'; how: How };

interface Said { id: string; text: string }

const turns = async () => { for (let turn = 0; turn < 10; turn += 1) await new Promise((resolve) => setImmediate(resolve)); };

function open() {
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  Object.assign(globalThis, {
    document: page,
    window: { setInterval: () => 0, clearInterval: () => undefined, setTimeout: () => 0, clearTimeout: () => undefined, location: { origin: 'https://ink.example', reload: () => undefined } },
    matchMedia: () => ({ matches: true }),
  });
  return {
    page,
    room: null as unknown as GuestRoom,
    server: { remarks: [] as Said[], note: ['It rains.'] },
    /** Asked of the server and not yet answered. */
    asked: [] as { id: string; what: 'say' | 'change' | 'remove'; answer: (how: How) => void }[],
    /** What the guest has said and not taken back, by its id. */
    said: new Set<string>(),
    taken: new Set<string>(),
    again: new Map<string, () => void>(),
    words: 0,
    looked: false,
  };
}
type World = ReturnType<typeof open>;

const given = (world: World) => ({
  of: {}, note: { title: 'Rain', lang: 'en', numbering: '', updatedAt: '' }, asked: null, pages: [], page: '', space: '', me: 'Wren',
  remarks: world.server.remarks.map(({ id, text }) => ({ id, parent: null, quote: '', text, at: null, by: 'guest', guest: { id: 'me', name: 'Wren' }, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' })),
  text: { type: 'doc', content: world.server.note.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) },
  library: { blocks: [], songSources: [], directives: {}, code: {}, previews: false },
});

async function enter(world: World): Promise<void> {
  const held = (id: string, what: 'say' | 'change' | 'remove', done: () => void) => new Promise<void>((resolve, reject) => {
    world.asked.push({
      id, what,
      answer: (how) => {
        if (how === 'ok' || how === 'lost') done();
        if (how === 'ok') resolve();
        else reject(how === 'pace' ? new Refused(429, { error: 'pace' }) : how === 'bad' ? new Refused(400, { error: 'text' }) : new TypeError('the line'));
      },
    });
  });
  Object.assign(api, {
    readNote: async () => given(world),
    sayOnNote: (_key: string, _page: string, { id, text }: Said) => held(id, 'say', () => { if (!world.server.remarks.some((one) => one.id === id)) world.server.remarks.push({ id, text }); }),
    changeOnNote: (_key: string, _page: string, id: string, text: string) => held(id, 'change', () => { world.server.remarks = world.server.remarks.map((one) => (one.id === id ? { ...one, text } : one)); }),
    removeOnNote: (_key: string, _page: string, id: string) => held(id, 'remove', () => { world.server.remarks = world.server.remarks.filter((one) => one.id !== id); }),
  });
  const entered = await GuestRoom.enter('key');
  world.room = (entered as { guest: GuestRoom }).guest;
}

/** The one on the screen that has arrived, the last of them. */
const arrived = (world: World) => world.room.remarks.findLast(({ id }) => world.server.remarks.some((one) => one.id === id))?.id;

async function move(world: World, act: Act): Promise<void> {
  const { room } = world;
  switch (act.op) {
    case 'say': {
      let send: (() => void) | undefined;
      const inside = room as unknown as { run: (work: () => Promise<unknown>, again?: () => void, over?: () => void) => Promise<void> };
      const run = inside.run.bind(room);
      // What the toast would offer to do again.
      inside.run = (work, again, over) => { send = again; return run(work, again, over); };
      const id = room.createRemark({ text: `w${world.words += 1}` });
      delete (inside as { run?: unknown }).run;
      world.said.add(id);
      world.again.set(id, send!);
      break;
    }
    case 'retry': {
      // Offered only for one that did not go.
      const one = [...world.again].find(([id]) => room.remarks.some((remark) => remark.id === id) && !world.asked.some((call) => call.id === id && call.what === 'say'));
      one?.[1]();
      break;
    }
    case 'edit': { const id = arrived(world); if (id) room.update('remark', id, { text: `w${world.words += 1}` }); break; }
    case 'remove': {
      const id = arrived(world);
      if (!id) break;
      room.remove('remark', id);
      world.said.delete(id);
      world.taken.add(id);
      break;
    }
    case 'answer': {
      const call = world.asked.shift();
      if (!call) break;
      // The server did not take it back: it is theirs to see again.
      if (call.what === 'remove' && world.taken.has(call.id) && act.how !== 'ok' && act.how !== 'lost' && world.server.remarks.some((one) => one.id === call.id) && !world.asked.some(({ id, what }) => id === call.id && what === 'remove')) {
        world.taken.delete(call.id);
        world.said.add(call.id);
      }
      // It cannot be said, and they are told so.
      if (call.what === 'say' && act.how === 'bad') world.said.delete(call.id);
      call.answer(act.how);
      break;
    }
    case 'look': world.page.dispatchEvent(new Event('visibilitychange')); world.looked = true; break;
    case 'write': world.server.note.push(`w${world.words += 1}`); world.looked = false; break;
  }
  await turns();
}

function look(world: World): [string, string][] {
  const wrong: [string, string][] = [];
  const shown = world.room.remarks.map(({ id }) => id);
  // While taking one back is under way, or did not get through, it may come into sight again with the next look.
  const unsure = new Set(world.asked.filter(({ what }) => what !== 'say').map(({ id }) => id));
  for (const id of world.said) if (!shown.includes(id) && !unsure.has(id)) wrong.push(['nothing-said-is-lost', id]);
  if (new Set(shown).size !== shown.length) wrong.push(['it-is-shown-once', shown.join()]);
  for (const id of world.taken) if (!unsure.has(id) && (shown.includes(id) || world.server.remarks.some((one) => one.id === id))) wrong.push(['what-is-taken-back-stays-away', id]);
  const text = world.room.doc.getXmlFragment('default').toString();
  if (world.looked && world.server.note.some((line) => !text.includes(line))) wrong.push(['the-text-is-the-servers', text]);
  return wrong;
}

const desk = host<World, Act, null, { wrong: [string, string][] }>({
  open: async () => { const world = open(); await enter(world); return world; },
  act: async (world, act) => { await move(world, act); return null; },
  observe: async (world) => ({ wrong: look(world) }),
  close: async (world) => { world.room.leave(); },
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'guest-room',
  maxSteps: 12,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => [
    choice<Act>({ op: 'say' }, 4),
    choice<Act>({ op: 'retry' }, 2),
    choice<Act>({ op: 'edit' }),
    choice<Act>({ op: 'remove' }, 3),
    choice<Act>({ op: 'look' }, 3),
    choice<Act>({ op: 'write' }),
    choice<Act>({ op: 'answer', how: 'ok' }, 4),
    choice<Act>({ op: 'answer', how: 'lost' }, 3),
    ...(['broke', 'pace', 'bad'] as const).map((how) => choice<Act>({ op: 'answer', how })),
  ],
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    for (const [rule, what] of world.snapshots.desk.wrong) assert(false, rule, `${rule} ${what}`);
  },
});
