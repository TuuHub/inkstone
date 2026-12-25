// An address somebody gave must not lead into the server's own network, not at
// once and not by being sent on. The real `face.ts` and `hooks.ts`; what would
// go out is caught, and nothing leaves this machine.

import { afterAll, beforeAll, describe, expect, spyOn, test } from 'bun:test';
import * as dns from 'node:dns/promises';

import { fetchOut, isInside, leadsOut } from '#core/server/face.ts';
import { sendOut } from '#core/server/hooks.ts';
import { onlyTo } from '../demo/elsewhere.ts';

const PROXIES = ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy'];
const kept = PROXIES.map((name) => [name, process.env[name]] as const);
// Behind a proxy names are its business, which is not what is looked at here.
beforeAll(() => { for (const name of PROXIES) delete process.env[name]; });
afterAll(() => { for (const [name, value] of kept) if (value !== undefined) process.env[name] = value; });

/**
 * What this file sends out, caught. Files share one process, and an app that
 * another one left behind still asks for `/api/me` now and then: that is none of
 * these calls, and is refused as it would be without a page.
 */
const catchFetch = (answer: (to: URL, init: RequestInit) => Promise<Response>) => {
  const sent: { to: URL; init: RequestInit }[] = [];
  const spy = spyOn(globalThis, 'fetch').mockImplementation((async (to: string | URL, init: RequestInit = {}) => {
    if (String(to).startsWith('/')) throw new TypeError('no page to ask from');
    sent.push({ to: new URL(to), init });
    return answer(new URL(to), init);
  }) as unknown as typeof fetch);
  return { sent, mockRestore: () => spy.mockRestore() };
};

const number = (address: string) => address.split('.').reduce((sum, part) => sum * 256 + Number(part), 0);
const written = (value: number) => [24, 16, 8, 0].map((shift) => Math.floor(value / 2 ** shift) % 256).join('.');
const block = (name: string): [first: number, last: number] => {
  const [address, bits] = name.split('/');
  const size = 2 ** (32 - Number(bits));
  const first = Math.floor(number(address!) / size) * size;
  return [first, first + size - 1];
};
/** The blocks of IANA's registry that no packet from outside comes from, but for those that are only for books. */
const SPECIAL = ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.168.0.0/16', '198.18.0.0/15', '224.0.0.0/4', '240.0.0.0/4'];
const isSpecial = (value: number) => SPECIAL.some((name) => { const [first, last] = block(name); return value >= first && value <= last; });

describe('what counts as inside', () => {
  test('every block of special addresses, from its first to its last', () => {
    for (const name of SPECIAL) {
      const [first, last] = block(name);
      for (const value of [first, first + 1, Math.floor((first + last) / 2), last]) {
        const address = written(value);
        // Also as IPv6 carries it, in either of its spellings.
        const hex = `${Math.floor(value / 65_536).toString(16)}:${(value % 65_536).toString(16)}`;
        expect([address, isInside(address), isInside(`::ffff:${address}`), isInside(`::ffff:${hex}`)]).toEqual([address, true, true, true]);
      }
    }
  });

  test('not what lies right before and after one', () => {
    for (const name of SPECIAL) {
      const [first, last] = block(name);
      for (const value of [first - 1, last + 1]) {
        if (value < 0 || value > 2 ** 32 - 1 || isSpecial(value) || written(value).startsWith('192.0.')) continue;
        expect([written(value), isInside(written(value))]).toEqual([written(value), false]);
      }
    }
  });

  // Only 192.0.0.0/24 and 192.0.2.0/24 are special. WordPress.com answers from 192.0.78.9.
  test('the rest of 192.0.0.0/16 is out in the world', () => {
    expect(['192.0.78.9', '192.0.78.17', '192.0.66.2'].filter(isInside)).toEqual([]);
  });
});

/** Ways to write what is inside. */
const INNER = ['http://127.0.0.1/', 'http://127.1/', 'http://2130706433/', 'http://0x7f.0.0.1/', 'http://0177.0.0.1/', 'http://%31%32%37.0.0.1/', 'http://１２７.0.0.1/', 'http://0/', 'http://[::]/', 'http://[::1]:8080/', 'http://[::ffff:10.0.0.1]/', 'http://[::127.0.0.1]/', 'http://[fd00::1]/', 'http://[fe80::1]/', 'http://[64:ff9b::a9fe:a9fe]/', 'http://[2002:7f00:1::]/', 'http://169.254.169.254/latest/meta-data/', 'http://user:word@10.0.0.1/', 'http://1.1.1.1@127.0.0.1/', 'http://127.0.0.1\\@1.1.1.1/', '//192.168.0.1/', 'http://localhost/', 'http://LOCALHOST./', 'http://a.localhost/', 'http://router.lan/', 'http://box.home.arpa/', 'http://intranet/', 'http://1.1.1.1:25/', 'file:///etc/passwd', 'gopher://1.1.1.1/', 'data:text/plain,x'];

/** Every answer sends on to the next of these, and the last is a page. What was asked for is kept. */
async function walk(start: string, hops: string[]): Promise<{ asked: string[]; found: boolean }> {
  const asked: string[] = [];
  const spy = catchFetch(async ({ href }, init) => {
    asked.push(href);
    expect(init.redirect).toBe('manual');
    const next = hops[asked.length - 1];
    return next === undefined ? new Response('page') : new Response(null, { status: [301, 302, 303, 307, 308][asked.length % 5]!, headers: { Location: next } });
  });
  try {
    return { asked, found: await fetchOut(start, AbortSignal.timeout(5000), {}) !== null };
  } finally { spy.mockRestore(); }
}

describe('being sent on', () => {
  test('no way of writing an inner address is asked for, at first or on the way', async () => {
    for (const inner of INNER) {
      expect([inner, await leadsOut(inner)]).toEqual([inner, false]);
      // A header has no letters beyond these.
      if (/[^ -~]/u.test(inner)) continue;
      for (const hops of [[inner], ['http://1.0.0.1/', inner], ['/on', 'https://8.8.8.8/', inner]]) {
        const { asked, found } = await walk('http://1.1.1.1/', hops);
        const whole = new URL(inner, asked.at(-1)).href;
        // An address without its beginning goes on from the one before, which is outside.
        expect([hops, found, asked.length, asked.includes(whole)]).toEqual([hops, false, hops.length, false]);
      }
    }
  });

  test('the whole way is followed where all of it is outside, and no further than four', async () => {
    expect((await walk('http://1.1.1.1/a', ['b', '//8.8.8.8/c'])).asked).toEqual(['http://1.1.1.1/a', 'http://1.1.1.1/b', 'http://8.8.8.8/c']);
    expect(await walk('http://1.1.1.1/', Array.from({ length: 9 }, () => '/again'))).toMatchObject({ found: false, asked: { length: 4 } });
  });
});

describe('a name that changes what it says', () => {
  const answer = (...addresses: string[]) => {
    let at = 0;
    return spyOn(dns, 'lookup').mockImplementation((async (_host: string, options?: { all?: boolean }) => {
      const address = addresses[Math.min(at++, addresses.length - 1)]!;
      return options?.all ? [{ address, family: 4 }] : { address, family: 4 };
    }) as typeof dns.lookup);
  };

  test('does not take a hook inside: what is looked up is what is called', async () => {
    const names = answer('93.184.216.34', '127.0.0.1');
    const out = catchFetch(async () => new Response('ok'));
    try {
      expect(await sendOut('https://changes.test/hook', { 'X-Told': 'yes' }, '{}')).toEqual({ status: 200, text: 'ok' });
      // Asked once, so there is no second answer to go by.
      expect(names).toHaveBeenCalledTimes(1);
      expect(out.sent.map(({ to, init }) => [to.href, init])).toMatchObject([['https://93.184.216.34/hook', { redirect: 'manual', headers: { Host: 'changes.test', 'X-Told': 'yes' }, tls: { serverName: 'changes.test' } }]]);
    } finally { names.mockRestore(); out.mockRestore(); }
  });

  test('is not called at all where any of what it says is inside', async () => {
    const names = spyOn(dns, 'lookup').mockImplementation((async () => [{ address: '93.184.216.34', family: 4 }, { address: '::1', family: 6 }]) as unknown as typeof dns.lookup);
    const out = catchFetch(async () => new Response('ok'));
    try {
      await expect(sendOut('https://changes.test/', {}, '{}')).rejects.toThrow('connection_refused');
      expect(await fetchOut('https://changes.test/', AbortSignal.timeout(3000), {})).toBeNull();
      expect(out.sent).toEqual([]);
    } finally { names.mockRestore(); out.mockRestore(); }
  });

  test('is tried at the next of its addresses where the first does not answer, and told a thing only once', async () => {
    const names = spyOn(dns, 'lookup').mockImplementation((async () => [{ address: '2606:4700::1', family: 6 }, { address: '93.184.216.34', family: 4 }]) as unknown as typeof dns.lookup);
    const asked: string[] = [];
    const out = catchFetch(async (to) => { asked.push(String(to)); if (to.hostname.startsWith('[')) throw new TypeError('no way there'); return new Response('ok'); });
    try {
      expect(await (await fetchOut('https://two.test/', AbortSignal.timeout(3000), {}))?.response.text()).toBe('ok');
      expect(asked).toEqual(['https://[2606:4700::1]/', 'https://93.184.216.34/']);
      await expect(sendOut('https://two.test/', {}, '{}')).rejects.toThrow();
      expect(asked).toHaveLength(3);
    } finally { names.mockRestore(); out.mockRestore(); }
  });

  // Whoever says nothing is not waited for, and is let go of once another has answered.
  test('is asked at the next as well where the first says nothing', async () => {
    const names = spyOn(dns, 'lookup').mockImplementation((async () => [{ address: '93.184.216.33', family: 4 }, { address: '93.184.216.34', family: 4 }]) as unknown as typeof dns.lookup);
    let isLeft = false;
    const out = catchFetch((to, { signal }) => (to.hostname.endsWith('34') ? Promise.resolve(new Response('ok'))
      : new Promise((_, fail) => { signal!.addEventListener('abort', () => { isLeft = true; fail(signal!.reason as Error); }); })));
    try {
      expect(await (await fetchOut('https://two.test/', AbortSignal.timeout(3000), {}))?.response.text()).toBe('ok');
      expect(isLeft).toBe(true);
    } finally { names.mockRestore(); out.mockRestore(); }
  });

  // Bun goes through a proxy only for addresses of its kind, and looks up all others by itself.
  test('is called by name only where a proxy does the asking', async () => {
    const names = spyOn(dns, 'lookup').mockImplementation((async () => [{ address: '93.184.216.34', family: 4 }]) as unknown as typeof dns.lookup);
    const out = catchFetch(async () => new Response('ok'));
    const proxy = 'http://127.0.0.1:3128';
    const called = async (env: Record<string, string>, address: string) => {
      for (const name of PROXIES) delete process.env[name];
      Object.assign(process.env, env);
      out.sent.length = 0;
      await fetchOut(address, AbortSignal.timeout(3000), {});
      return out.sent[0]!.to.hostname;
    };
    try {
      expect(await called({ HTTPS_PROXY: proxy }, 'https://named.test/')).toBe('named.test');
      expect(await called({ HTTP_PROXY: proxy }, 'http://named.test/')).toBe('named.test');
      for (const [env, address] of [
        [{ HTTPS_PROXY: proxy }, 'http://named.test/'], [{ HTTP_PROXY: proxy }, 'https://named.test/'],
        ...['named.test', '.test', '*.test', 'other.example, test', '*'].map((not) => [{ HTTPS_PROXY: proxy, no_proxy: not }, 'https://named.test/'] as const),
      ] as const) {
        expect([env, await called(env, address)]).toEqual([env, '93.184.216.34']);
        // Else it would go to the proxy after all, which knows it by another name now.
        expect((out.sent[0]!.init as { proxy?: unknown }).proxy).toBe(false);
      }
    } finally { for (const name of PROXIES) delete process.env[name]; names.mockRestore(); out.mockRestore(); }
  });

  test('is known to the demo by the name, and not by the number that is called', async () => {
    const names = answer('93.184.216.34');
    const real = globalThis.fetch;
    onlyTo([], async ({ href, host }) => (host === 'known.test' ? new Response(href) : null));
    try {
      expect(await (await fetchOut('https://known.test/feed?page=2', AbortSignal.timeout(3000), {}))?.response.text()).toBe('https://known.test/feed?page=2');
      await expect(fetchOut('https://other.test/', AbortSignal.timeout(3000), {})).rejects.toThrow('does not ask other.test');
    } finally { globalThis.fetch = real; names.mockRestore(); }
  });

  // `localhost.` stands for a name that says 93.184.216.34 first and 127.0.0.1 then. Link cards, `add_file`
  // and the client id of an app that asks for leave all go this way.
  test('does not take a card inside', async () => {
    let reached = 0;
    const serve = () => { reached += 1; return new Response('<title>inside</title>', { headers: { 'Content-Type': 'text/html' } }); };
    // Only these ports are gone to.
    let inner: ReturnType<typeof Bun.serve>;
    try { inner = Bun.serve({ port: 8443, hostname: '127.0.0.1', fetch: serve }); } catch { inner = Bun.serve({ port: 8080, hostname: '127.0.0.1', fetch: serve }); }
    const names = answer('93.184.216.34');
    try {
      await fetchOut(`http://localhost.:${inner.port}/`, AbortSignal.timeout(3000), {}).catch(() => null);
      expect(reached).toBe(0);
    } finally { names.mockRestore(); void inner.stop(true); }
  });
});
