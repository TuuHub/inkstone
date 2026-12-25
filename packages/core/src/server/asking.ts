// How a site is asked for its own pages: to see whether a post is live, to show a
// draft on one, and for a link card. Some sites turn away whatever is not a
// browser. A name can be made up by anybody, so each of these calls is signed
// with the key the site has too, and it can let Inkstone in and nobody else.

import { createHmac } from 'node:crypto';

const HOPS = 5;

/** What goes along with a call for this address. Without a key it is only the name. */
export function signed(address: string, key: string | null, now = Date.now()): Record<string, string> {
  const url = new URL(address);
  url.hash = '';
  const time = String(Math.floor(now / 1000));
  return {
    'User-Agent': 'inkstone',
    // The address and the time are in it, so what somebody on the way overhears opens nothing else, and that not for long.
    ...(key ? { 'X-Inkstone-Time': time, 'X-Inkstone-Signature': `sha256=${createHmac('sha256', key).update(`${time}.${url.href}`).digest('hex')}` } : {}),
  };
}

/** Asks for a page, and goes after it where it is sent on to. Each address is signed for itself, and only while it is the site's. */
export async function askSite(address: string, key: string | null, init: { headers: Record<string, string>; signal: AbortSignal }): Promise<{ response: Response; url: string }> {
  const { origin } = new URL(address);
  let url = address;
  for (let hop = 0; hop < HOPS; hop += 1) {
    const response = await fetch(url, { signal: init.signal, redirect: 'manual', headers: { ...init.headers, ...signed(url, new URL(url).origin === origin ? key : null) } });
    const next = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !next) return { response, url };
    await response.body?.cancel();
    url = new URL(next, url).href;
  }
  throw new Error('Sent on too often');
}
