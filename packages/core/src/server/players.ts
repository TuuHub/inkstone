// What plays behind an address that does not say so itself: the short ones that
// apps give out, the songs of QQ Music, and the pages of Xiaoyuzhou and
// Bandcamp. Only their own servers are asked.

import { BANDCAMP, embedOf, EPISODE, leadsOn, qqNameOf, type Player } from '../../../import/src/embeds.ts';
import { AS, askOut, begin, lettersOf, plain } from './face.ts';

const headers = { 'User-Agent': AS };
const TIMEOUT = 6_000;
const HOPS = 4;

type Get = (address: string) => Promise<string | null>;

const framed = (address: string): Player | null => { const known = embedOf(address); return known && { type: 'embed', attrs: known }; };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const https = (address: unknown): string => (typeof address === 'string' && URL.parse(address)?.protocol === 'https:' ? new URL(address).href : '');

/** The number of a song, which is what its player goes by. */
async function qqSong(name: string, get: Get): Promise<Player | null> {
  const { data } = JSON.parse(await get(`https://c.y.qq.com/v8/fcg-bin/fcg_play_single_song.fcg?songmid=${name}&format=json`) ?? '{}') as { data?: { id?: unknown }[] };
  const id = data?.[0]?.id;
  return typeof id === 'number' && id > 0 ? framed(`https://i.y.qq.com/v8/playsong.html?songid=${id}`) : null;
}

/** Xiaoyuzhou has no player for other pages, but says where the sound is. */
async function episode(page: string, address: string): Promise<Player | null> {
  let [cover, said] = ['', ''];
  await new HTMLRewriter()
    .on('meta[property="og:image"]', { element(meta) { cover ||= https(meta.getAttribute('content')); } })
    .on('script[type="application/ld+json"]', { text(part) { said += part.text; } })
    .transform(new Response(page)).text();
  const about: unknown = JSON.parse(said);
  if (!isRecord(about) || !isRecord(about.associatedMedia)) return null;
  const src = https(about.associatedMedia.contentUrl);
  const [show, name] = [isRecord(about.partOfSeries) ? about.partOfSeries.name : '', about.name].map((one) => plain(typeof one === 'string' ? one : '', 300));
  const title = [show, name].filter(Boolean).join(' - ');
  // Its name leads to where it can be followed.
  return src && title ? { type: 'audio', attrs: { src, cover }, content: [{ type: 'text', text: title, marks: [{ type: 'link', attrs: { href: address } }] }] } : null;
}

async function bandcamp(page: string): Promise<Player | null> {
  let said = '';
  await new HTMLRewriter().on('meta[name="bc-page-properties"]', { element(meta) { said = meta.getAttribute('content') ?? ''; } }).transform(new Response(page)).text();
  const about: unknown = JSON.parse(plain(said, 1000));
  if (!isRecord(about) || typeof about.item_id !== 'number') return null;
  const src = `https://bandcamp.com/EmbeddedPlayer/${about.item_type === 't' ? 'track' : 'album'}=${about.item_id}/size=large/tracklist=false/artwork=small/`;
  return { type: 'embed', attrs: { src, w: null, h: 120 } };
}

/** Null when there is nothing, or nobody answers. */
export async function playerAt(address: string, ask: typeof askOut = askOut): Promise<Player | null> {
  const signal = AbortSignal.timeout(TIMEOUT);
  const get: Get = async (from) => {
    const response = await ask(from, { signal, headers });
    return response?.ok ? lettersOf(await begin(response), 'charset=utf-8') : null;
  };
  let at = address.trim();
  try {
    for (let hop = 0; hop < HOPS; hop += 1) {
      const known = framed(at);
      if (known) return known;
      if (!leadsOn(at)) return null;
      const name = qqNameOf(at);
      if (name) return await qqSong(name, get);
      const { host, pathname, origin } = new URL(at);
      const isEpisode = EPISODE.test(host + pathname);
      if (isEpisode || BANDCAMP.test(host + pathname)) {
        const page = await get(origin + pathname);
        if (!page) return null;
        return isEpisode ? await episode(page, origin + pathname) : await bandcamp(page);
      }
      const response = await ask(at, { signal, headers });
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
