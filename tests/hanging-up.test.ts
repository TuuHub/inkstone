import { expect, test } from 'bun:test';

import { sockets } from '../packages/core/src/server/machine.ts';
import { Place } from './fakes.ts';

/** As much of a library as the lines need. The others are told who left, as they are in a text that somebody was in. */
function library() {
  const lines = new Set<any>();
  const heard: string[] = [];
  const to = {
    lines,
    hear: (_line: unknown, message: string) => { heard.push(message); },
    together: (work: () => void) => { work(); return true; },
    leave: (line: any) => { if (lines.delete(line)) for (const other of lines) other.send('somebody left', true); },
  };
  /** As Bun has it: whoever is hung up on is gone before `close` comes back. */
  const join = () => {
    const got: string[] = [];
    const socket: any = {
      data: { to, session: null }, readyState: WebSocket.OPEN,
      cork: (work: () => unknown) => work(),
      send: (word: string) => { got.push(word); return 1; },
      close: () => { socket.readyState = WebSocket.CLOSED; void sockets.close!(socket, 1000, ''); },
      terminate: () => socket.close(),
    };
    void sockets.open!(socket);
    return { socket, got, line: socket.data.line };
  };
  return { heard, join };
}

test('somebody who is hung up on while words of theirs wait does not stop the server', async () => {
  const { heard, join } = library();
  const [one, other] = [join(), join()];
  one.line.close(4403, 'shut');
  void sockets.message!(one.socket, 'from the one');
  await Bun.sleep(50);
  void sockets.message!(other.socket, 'from the other');
  await Bun.sleep(50);
  expect(heard).toContain('from the other');
});

test('whoever was told something just before another is hung up on goes on hearing', async () => {
  const { join } = library();
  const [stays, goes] = [join(), join()];
  stays.line.send('first');
  goes.line.close(4401, 'signed out');
  await Bun.sleep(300);
  stays.line.send('second');
  await Bun.sleep(300);
  expect(stays.got).toEqual(['first', 'somebody left', 'second']);
});

test('the same holds for what could wait', async () => {
  const { join } = library();
  const [stays, slow] = [join(), join()];
  for (const { line } of [stays, slow]) line.send('at once');
  await Bun.sleep(20);
  // Too much is waiting for this one, so it is hung up on when it is told the next thing.
  slow.socket.send = () => 0;
  for (const { line } of [stays, slow]) line.send('later', true);
  await Bun.sleep(600);
  stays.line.send('last');
  await Bun.sleep(300);
  expect(stays.got).toEqual(['at once', 'later', 'somebody left', 'last']);
});

test('very many can be hung up on at once', async () => {
  const { heard, join } = library();
  const all = Array.from({ length: 5000 }, join);
  const stays = join();
  for (const { line } of all) line.close(4403, 'shut');
  void sockets.message!(stays.socket, 'from who stays');
  await Bun.sleep(300);
  expect(heard).toEqual(['from who stays']);
  expect(all.every(({ socket }) => socket.readyState === WebSocket.CLOSED)).toBe(true);
});

test('a library that closes says so to those who are in it', async () => {
  const at = await new Place().start();
  const line = new WebSocket(`${at.origin.replace('http', 'ws')}/sync`, { headers: { cookie: at.cookie, origin: at.origin } } as never);
  await new Promise((done) => { line.onopen = done; });
  const { promise, resolve } = Promise.withResolvers<number>();
  line.onclose = ({ code }) => resolve(code);
  const { app, server } = (at as any).up;
  app.close();
  void server.stop(true);
  expect(await promise).toBe(4409);
  at.stop();
});
