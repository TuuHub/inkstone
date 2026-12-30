// Addresses that have something to show in place: a film, a song list, a board.

export interface Embed { src: string; w: number | null; h: number | null }

const film = (src: string): Embed => ({ src, w: 16, h: 9 });
const tall = (src: string, h: number): Embed => ({ src, w: null, h });
const qqSong = (id: string) => tall(`https://i.y.qq.com/n2/m/outchain/player/index.html?songid=${id}&songtype=0`, 66);
/** At SoundCloud, pages that are nobody's, and those of somebody that are no song. */
const NO_SOUND = /^(?:discover|search|you|stream|upload|settings|pages|charts|people|jobs|terms-of-use)\/|^[\w-]+\/(?:tracks|popular-tracks|albums|sets|reposts|likes|followers|following|comments)\/?$/u;

const KNOWN: [RegExp, (match: RegExpMatchArray, url: URL) => Embed | null][] = [
  [/^(?:www\.|m\.|music\.)?youtube(?:-nocookie)?\.com\/(?:watch|(?:shorts|embed|live)\/([\w-]{6,}))/u, ([, path], url) => {
    const id = path ?? url.searchParams.get('v');
    const start = Number.parseInt(url.searchParams.get('t') ?? url.searchParams.get('start') ?? '', 10);
    return id ? film(`https://www.youtube-nocookie.com/embed/${id}${start ? `?start=${start}` : ''}`) : null;
  }],
  [/^youtu\.be\/([\w-]{6,})/u, ([, id]) => film(`https://www.youtube-nocookie.com/embed/${id}`)],
  [/^(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)/u, ([, id]) => film(`https://player.vimeo.com/video/${id}`)],
  [/^(?:www\.|m\.)?bilibili\.com\/video\/(BV\w+)/u, ([, id], url) => film(`https://player.bilibili.com/player.html?bvid=${id}&page=${Number(url.searchParams.get('p')) || 1}&autoplay=0`)],
  [/^open\.spotify\.com\/(?:intl-\w+\/)?(?:embed\/)?(track|album|playlist|episode|show|artist)\/(\w+)/u, ([, kind, id]) => tall(`https://open.spotify.com/embed/${kind}/${id}`, kind === 'track' || kind === 'episode' ? 152 : 352)],
  // The phone's pages are at y.music.163.com/m/…
  [/^(?:y\.)?music\.163\.com\/(?:#\/)?(?:m\/)?(song|playlist|album)\b(?:\/(\d+))?/u, ([, kind, path], url) => {
    const id = path ?? url.searchParams.get('id') ?? url.hash.match(/[?&]id=(\d+)/u)?.[1];
    return id && /^\d+$/u.test(id) ? tall(`https://music.163.com/outchain/player?type=${{ song: 2, playlist: 0, album: 1 }[kind!]}&id=${id}&auto=0&height=${kind === 'song' ? 66 : 430}`, kind === 'song' ? 86 : 450) : null;
  }],
  // Its player only knows a song by its number. Most addresses have another name for it: `leadsOn`.
  [/^y\.qq\.com\/n\/ryqq(?:_v2)?\/songDetail\/(\d{1,12})\/?$/u, ([, id]) => qqSong(id!)],
  [/^i\.y\.qq\.com\/(?:v8\/playsong\.html|n2\/m\/outchain\/player\/index\.html)$/u, (_match, url) => {
    const id = url.searchParams.get('songid');
    return id && /^[1-9]\d*$/u.test(id) ? qqSong(id) : null;
  }],
  [/^(?:www\.|m\.)?soundcloud\.com\/([\w-]+\/(sets\/)?[\w-]+(?:\/s-\w+)?)\/?$/u, ([, path, set]) => (NO_SOUND.test(path!) ? null : tall(`https://w.soundcloud.com/player/?url=${encodeURIComponent(`https://soundcloud.com/${path}`)}`, set ? 450 : 166))],
  [/^(?:embed\.)?music\.apple\.com(\/[a-z]{2}\/playlist\/(?:[^/]+\/)?pl\.[\w-]+)\/?$/u, ([, path]) => tall(`https://embed.music.apple.com${path}`, 450)],
  [/^(?:www\.)?loom\.com\/(?:share|embed)\/(\w+)/u, ([, id]) => film(`https://www.loom.com/embed/${id}`)],
  [/^codepen\.io\/([\w-]+)\/(?:pen|embed)\/(\w+)/u, ([, who, id]) => tall(`https://codepen.io/${who}/embed/${id}?default-tab=result`, 420)],
  [/^(?:www\.|embed\.)?figma\.com\/(?:file|design|proto|board)\//u, (_match, url) => tall(`https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(url.href)}`, 450)],
];

/** What to frame for an address somebody would paste, when there is something. */
export function embedOf(address: string): Embed | null {
  const url = URL.parse(address.trim());
  if (!url || !/^https?:$/u.test(url.protocol)) return null;
  const place = url.host + url.pathname + (url.hash.startsWith('#/') ? url.hash : '');
  for (const [pattern, make] of KNOWN) {
    const match = place.match(pattern);
    if (match) return make(match, url);
  }
  return null;
}

/** The name of a song in the addresses of QQ Music. */
export const qqNameOf = (address: string): string | null => {
  const url = URL.parse(address);
  const name = url?.host === 'y.qq.com' ? url.pathname.match(/^\/n\/(?:ryqq(?:_v2)?\/songDetail|yqq\/song)\/(\w+?)(?:_num)?(?:\.html)?\/?$/u)?.[1]
    : url?.host === 'i.y.qq.com' && url.pathname === '/v8/playsong.html' ? url.searchParams.get('songmid') : null;
  return name && /^\w{14}$/u.test(name) ? name : null;
};

/** Short addresses that the apps give out to be shared. */
const SHORT = /^(?:163cn\.tv\/\w+|c6?\.y\.qq\.com\/base\/fcgi-bin\/u|spotify\.link\/\w+|on\.soundcloud\.com\/\w+)\/?$/u;

/** An address that has something to show, but only says what to whoever asks there. */
export function leadsOn(address: string): boolean {
  const url = URL.parse(address.trim());
  return url !== null && /^https?:$/u.test(url.protocol) && !embedOf(address) && (SHORT.test(url.host + url.pathname) || qqNameOf(url.href) !== null);
}

/** What the apps of NetEase and QQ Music copy has the name of the song around its address. */
export function sharedIn(text: string): string | null {
  if (text.length > 500 || !/@(?:网易云音乐|QQ音乐)\s*[)）]?\s*$/u.test(text)) return null;
  const [address, another] = text.match(/https?:\/\/[^\s()（）@]+/gu) ?? [];
  return address && !another && (embedOf(address) || leadsOn(address)) ? address : null;
}

/** An address as it is said. */
export const bareUrl = (url: string): string => url.replace(/^https?:\/\/(?:www\.)?/iu, '').replace(/\/$/u, '');

/** The page a frame was made from, for whoever wants to go there and not to see it in place. */
export function pageOf(src: string): string {
  const url = URL.parse(src.replace(/^\/\//u, 'https://'));
  if (!url) return src;
  const at = url.host + url.pathname;
  const film = at.match(/^(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([\w-]{6,})$/u)?.[1];
  if (film) return `https://www.youtube.com/watch?v=${film}${url.searchParams.get('start') ? `&t=${url.searchParams.get('start')}` : ''}`;
  const vimeo = at.match(/^player\.vimeo\.com\/video\/(\d+)$/u)?.[1];
  if (vimeo) return `https://vimeo.com/${vimeo}`;
  if (at === 'player.bilibili.com/player.html' && url.searchParams.get('bvid')) return `https://www.bilibili.com/video/${url.searchParams.get('bvid')}${Number(url.searchParams.get('page')) > 1 ? `?p=${url.searchParams.get('page')}` : ''}`;
  if (at.startsWith('open.spotify.com/embed/')) return `https://open.spotify.com/${at.slice(23)}`;
  if (at.startsWith('www.loom.com/embed/')) return `https://www.loom.com/share/${at.slice(19)}`;
  if (at === 'music.163.com/outchain/player' && url.searchParams.get('id')) return `https://music.163.com/${{ 0: 'playlist', 1: 'album' }[url.searchParams.get('type') ?? ''] ?? 'song'}?id=${url.searchParams.get('id')}`;
  if (at === 'i.y.qq.com/n2/m/outchain/player/index.html' && url.searchParams.get('songid')) return `https://i.y.qq.com/v8/playsong.html?songid=${url.searchParams.get('songid')}`;
  if (at === 'w.soundcloud.com/player/' && url.searchParams.get('url')?.startsWith('https://soundcloud.com/')) return url.searchParams.get('url')!;
  if (at.startsWith('embed.music.apple.com/')) return `https://music.apple.com/${at.slice(22)}`;
  return src;
}

/** Frames that are films, whatever size they came with. */
export const isFilm = (src: string) => /^https?:\/\/(?:www\.youtube(?:-nocookie)?\.com\/embed|player\.vimeo\.com|player\.bilibili\.com|www\.loom\.com\/embed)\b/u.test(src.replace(/^\/\//u, 'https://'));

export const isFrameable = (src: string) => {
  const url = URL.parse(src);
  return url?.protocol === 'https:';
};
