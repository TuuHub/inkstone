// Three rounds of asking for an update. One or two requests arrive together,
// and the hook accepts or refuses them. After a refusal one can try again.
// After it accepts, even a restart must not ask it twice.

import { openDatabase } from '#core/server/machine.ts';
import { Updates } from '#core/server/updates.ts';

const wrong = new Set<string>();
const real = globalThis.fetch;
for (let sequence = 0; sequence < 64; sequence += 1) {
  const db = openDatabase(':memory:');
  const address = 'https://host.example/deploy';
  const make = () => {
    const updates = new Updates(db, { updates: true, updater: { address, token: null } }, async () => ({ version: '1.3.0', url: address }));
    updates.now = '1.2.0';
    return updates;
  };
  let updates = make();
  let accepted = false;
  for (let round = 0; round < 3; round += 1) {
    const step = sequence >> (2 * round);
    const ok = Boolean(step & 1);
    let calls = 0;
    globalThis.fetch = (async () => { calls += 1; return new Response(null, { status: ok ? 200 : 500 }); }) as unknown as typeof fetch;
    const answers = await Promise.allSettled(Array.from({ length: step & 2 ? 2 : 1 }, () => updates.bring()));
    if (calls > 1) wrong.add('asked-twice');
    else if (calls !== (accepted ? 0 : 1)) wrong.add(accepted ? 'asked-after-success' : 'missed-request');
    accepted ||= ok;
    if (answers.some((one) => accepted ? one.status !== 'fulfilled' || !one.value : one.status !== 'rejected')) wrong.add('wrong-answer');
    if (accepted) updates = make();
  }
  db.close();
}
globalThis.fetch = real;
console.log(`64 update sequences, ${wrong.size} wrong`, [...wrong]);
process.exit(wrong.size ? 1 : 0);
