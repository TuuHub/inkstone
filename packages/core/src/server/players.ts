// The player behind an address that does not say itself what it leads to: the
// short ones that apps give out, and the songs of QQ Music. Only their own
// servers are asked.

import { embedOf, leadsOn, qqNameOf, type Embed } from '../../../import/src/embeds.ts';
import { AS, askOut, begin, lettersOf } from './face.ts';

const headers = { 'User-Agent': AS };
const TIMEOUT = 6_000;
const HOPS = 4;
/** All that is said of one song is a few KB. */
const LIMIT = 64 * 1024;

/** The number of a song, which is what its player goes by. */
async function numberOf(name: string, signal: AbortSignal, get: typeof askOut): Promise<number | null> {
  const response = await get(`https://c.y.qq.com/v8/fcg-bin/fcg_play_single_song.fcg?songmid=${name}&format=json`, { signal, headers });
  if (!response?.ok) return null;
  const { data } = JSON.parse(lettersOf(await begin(response, LIMIT), 'charset=utf-8')) as { data?: { id?: unknown }[] };
  const id = data?.[0]?.id;
  return typeof id === 'number' && id > 0 ? id : null;
}

/** Null when there is none, or nobody answers. */
export async function playerAt(address: string, get: typeof askOut = askOut): Promise<Embed | null> {
  const signal = AbortSignal.timeout(TIMEOUT);
  let at = address.trim();
  try {
    for (let hop = 0; hop < HOPS; hop += 1) {
      const known = embedOf(at);
      if (known) return known;
      if (!leadsOn(at)) return null;
      const name = qqNameOf(at);
      if (name) {
        const id = await numberOf(name, signal, get);
        return id ? embedOf(`https://i.y.qq.com/v8/playsong.html?songid=${id}`) : null;
      }
      const response = await get(at, { signal, headers });
      const next = response?.headers.get('location');
      await response?.body?.cancel();
      if (!next) return null;
      at = new URL(next, at).href;
    }
  } catch {
    // Whoever does not answer has no player, and the address stays a link.
  }
  return null;
}
