// A wrong address is said at the start, and not found out when nobody can sign in.

import { expect, test } from 'bun:test';

import { configFrom } from '../src/server/config.ts';

const from = (ORIGIN?: string) => configFrom({}, { ORIGIN, PORT: '4700' }).origin;

test('the address is taken as a browser says it', () => {
  expect([from(), from(''), from(' https://Write.example.com/ '), from('http://192.168.1.20:4680'), from('https://write.example.com:443')])
    .toEqual(['http://localhost:4700', 'http://localhost:4700', 'https://write.example.com', 'http://192.168.1.20:4680', 'https://write.example.com']);
});

test('one that cannot work is refused, with what is wrong', () => {
  for (const address of ['write.example.com', 'localhost:4680', 'https://', 'ftp://write.example.com']) expect(() => from(address)).toThrow('has to be the whole address');
  for (const address of ['https://example.com/write', 'https://example.com/?a', 'https://me:secret@example.com']) expect(() => from(address)).toThrow('without a path');
});

test('the server says it in one line, and does not start', async () => {
  const run = Bun.spawn(['bun', 'src/server/main.ts'], { env: { ...process.env, ORIGIN: 'write.example.com', DATA_DIR: '/nowhere' }, stdout: 'pipe', stderr: 'pipe' });
  expect(await run.exited).toBe(1);
  expect((await new Response(run.stderr).text()).trim()).toBe('ORIGIN has to be the whole address that is opened in the browser, such as https://write.example.com. It is write.example.com');
});
