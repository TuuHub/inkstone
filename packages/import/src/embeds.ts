// Addresses that have something to show in place: a film, a song list, a board.

export interface Embed { src: string; w: number | null; h: number | null }

const film = (src: string): Embed => ({ src, w: 16, h: 9 });
const tall = (src: string, h: number): Embed => ({ src, w: null, h });

const KNOWN: [RegExp, (match: RegExpMatchArray, url: URL) => Embed | null][] = [
  [/^(?:www\.|m\.)?youtube(?:-nocookie)?\.com\/(?:watch|(?:shorts|embed|live)\/([\w-]{6,}))/u, ([, path], url) => {
    const id = path ?? url.searchParams.get('v');
    const start = Number.parseInt(url.searchParams.get('t') ?? url.searchParams.get('start') ?? '', 10);
    return id ? film(`https://www.youtube-nocookie.com/embed/${id}${start ? `?start=${start}` : ''}`) : null;
  }],
  [/^youtu\.be\/([\w-]{6,})/u, ([, id]) => film(`https://www.youtube-nocookie.com/embed/${id}`)],
  [/^(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)/u, ([, id]) => film(`https://player.vimeo.com/video/${id}`)],
  [/^(?:www\.|m\.)?bilibili\.com\/video\/(BV\w+)/u, ([, id], url) => film(`https://player.bilibili.com/player.html?bvid=${id}&page=${Number(url.searchParams.get('p')) || 1}&autoplay=0`)],
  [/^open\.spotify\.com\/(?:intl-\w+\/)?(?:embed\/)?(track|album|playlist|episode|show|artist)\/(\w+)/u, ([, kind, id]) => tall(`https://open.spotify.com/embed/${kind}/${id}`, kind === 'track' || kind === 'episode' ? 152 : 352)],
  [/^music\.163\.com\/(?:#\/)?(song|playlist|album)\b/u, ([, kind], url) => {
    const id = url.searchParams.get('id') ?? url.hash.match(/[?&]id=(\d+)/u)?.[1];
    return id ? tall(`https://music.163.com/outchain/player?type=${{ song: 2, playlist: 0, album: 1 }[kind!]}&id=${id}&auto=0&height=${kind === 'song' ? 66 : 430}`, kind === 'song' ? 86 : 450) : null;
  }],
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

/** Frames that are films, whatever size they came with. */
export const isFilm = (src: string) => /^https?:\/\/(?:www\.youtube(?:-nocookie)?\.com\/embed|player\.vimeo\.com|player\.bilibili\.com|www\.loom\.com\/embed)\b/u.test(src.replace(/^\/\//u, 'https://'));

export const isFrameable = (src: string) => {
  const url = URL.parse(src);
  return url?.protocol === 'https:';
};
