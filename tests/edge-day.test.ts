// The first day of an Inkstone at the edge, with a sleep between every two steps.

import { afterEach, expect, test } from 'bun:test';

import { first, LINK_KEY, person, quiet, shut } from './edge-person.ts';
import { Authenticator } from '@bunizao/sign-in/testing';
import { edge } from './edge.ts';

afterEach(shut);

test('the first day: a key, an account, a password, a link, and each way in again', async () => {
  const { world, me } = await first();
  await world.sleep();
  expect((await me.ask('GET', '/api/me')).data).toMatchObject({ in: true, origin: world.origin });
  expect((await me.ask('POST', '/api/account/password', { password: 'correct horse' })).status).toBe(200);
  await world.sleep();
  const other = person(world);
  expect((await other.ask('POST', '/api/login/password', { email: 'lin@example.com', password: 'correct horse' })).status).toBe(200);
  await world.sleep();
  const link = await other.ask('POST', '/link', undefined, { authorization: `Bearer ${LINK_KEY}` });
  const code = /#(\S+)/u.exec(link.text)![1];
  await world.sleep();
  expect((await person(world).ask('POST', '/api/login/link', { code })).status).toBe(200);
  await world.sleep();
  expect((await person(world).ask('POST', '/api/login/link', { code })).status).toBe(401);
  expect((await person(world).ask('POST', '/api/login/key', { key: LINK_KEY })).status).toBe(401);
  quiet(world);
});

for (const asleep of [false, true]) {
  test(`a passkey is added and lets its owner in${asleep ? ', with a sleep between question and answer' : ''}`, async () => {
    const { world, me } = await first();
    const nap = async () => { if (asleep) await world.sleep(); };
    const key = new Authenticator(world.origin);
    const asked = (await me.ask('POST', '/api/passkey/options', {})).data;
    await nap();
    expect((await me.ask('POST', '/api/passkey/register', key.register(asked))).status).toBe(200);
    const again = person(world);
    const options = (await again.ask('POST', '/api/login/options')).data;
    await nap();
    expect((await again.ask('POST', '/api/login/passkey', key.login(options))).status).toBe(200);
    quiet(world);
  });
}

for (const asleep of [false, true]) {
  test(`wrong keys and wrong passwords are counted${asleep ? ', also with a sleep after each' : ''}`, async () => {
    const { world, me } = await first();
    await me.ask('POST', '/api/account/password', { password: 'correct horse' });
    const stranger = person(world);
    const passwords: number[] = [];
    const keys: number[] = [];
    for (let at = 0; at < 12; at += 1) {
      passwords.push((await stranger.ask('POST', '/api/login/password', { email: 'lin@example.com', password: `wrong horse ${at}` })).status);
      keys.push((await stranger.ask('POST', '/link', undefined, { authorization: 'Bearer not this one at all' })).status);
      if (asleep) await world.sleep();
    }
    expect([passwords.includes(429), keys.includes(429)]).toEqual([true, true]);
  });
}

for (const [what, CONFIG] of [['cut off', '{"code": '], ['that is no object', 'null']] as const) {
  test(`a CONFIG ${what} is said on the page`, async () => {
    const world = edge({ env: { LINK_KEY, CONFIG } });
    try {
      const answer = await world.request('/');
      expect([answer.status, await answer.text()]).toEqual([503, expect.stringMatching(/config/iu)]);
    } finally { world.close(); }
  });
}

test('after an update there is a way back, and it is taken', async () => {
  const { world, me } = await first();
  await me.post('Before', 'Written before the update.', 'post-before');
  // As a library that another build left, when the new one comes.
  world.db.exec("UPDATE about SET ran = '0.9.0 earlier'");
  world.deploy();
  const by = { authorization: `Bearer ${LINK_KEY}` };
  const all = await me.ask('POST', '/back', undefined, by);
  const bookmark = /^\s+([\w-]+)$/mu.exec(all.text)![1]!;
  await me.post('After', 'Written after it.', 'post-after');
  const posts = () => world.db.query<{ id: string }, []>("SELECT id FROM records WHERE model = 'post' ORDER BY id").all().map(({ id }) => id);
  expect(posts()).toEqual(['post-after', 'post-before']);
  expect((await me.ask('POST', `/back?to=${bookmark}`, undefined, by)).text).toContain('Going back.');
  await world.advance(1000);
  expect((await me.ask('GET', '/api/me')).data.in).toBe(true);
  expect(posts()).toEqual(['post-before']);
});
