// The player behind an address of a film or of music, and behind the ones that
// only say where they lead when they are asked. Nothing leaves this machine.

import { expect, test } from 'bun:test';

import { embedOf, leadsOn, pageOf, sharedIn } from '#import/embeds.ts';
import { playerAt } from '#core/server/players.ts';

const QQ = 'https://i.y.qq.com/n2/m/outchain/player/index.html?songid=97773&songtype=0';
const NETEASE = 'https://music.163.com/outchain/player?type=2&id=1&auto=0&height=66';
const SOUND = 'https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fada%2Frain';

test('music, by every address its own app and pages have for it', () => {
  const ALL: Record<string, string[]> = {
    [NETEASE]: ['https://music.163.com/song?id=1', 'https://music.163.com/#/song?id=1', 'https://y.music.163.com/m/song?id=1&uct2=a&app_version=9', 'https://y.music.163.com/m/song/1/?userid=2', 'https://music.163.com/#/m/song?id=1'],
    'https://music.163.com/outchain/player?type=0&id=7&auto=0&height=430': ['https://music.163.com/m/playlist?a=b&id=7', 'https://y.music.163.com/m/playlist?id=7', 'https://music.163.com/#/playlist?id=7'],
    'https://music.163.com/outchain/player?type=1&id=7&auto=0&height=430': ['https://y.music.163.com/m/album?id=7'],
    [QQ]: ['https://y.qq.com/n/ryqq/songDetail/97773', 'https://y.qq.com/n/ryqq_v2/songDetail/97773?songtype=0', 'https://i.y.qq.com/v8/playsong.html?ADTAG=a&songid=97773', QQ],
    [SOUND]: ['https://soundcloud.com/ada/rain', 'https://m.soundcloud.com/ada/rain?utm_source=clipboard', 'https://soundcloud.com/ada/rain/'],
    'https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fada%2Fsets%2Fstorms': ['https://soundcloud.com/ada/sets/storms'],
    'https://embed.music.apple.com/cn/playlist/rain/pl.abc-1': ['https://music.apple.com/cn/playlist/rain/pl.abc-1?l=en', 'https://embed.music.apple.com/cn/playlist/rain/pl.abc-1'],
    'https://open.spotify.com/embed/track/a1': ['https://open.spotify.com/track/a1?si=2', 'https://open.spotify.com/intl-ja/track/a1'],
    'https://www.youtube-nocookie.com/embed/abcdefghijk': ['https://music.youtube.com/watch?v=abcdefghijk&si=1'],
    'https://www.youtube-nocookie.com/embed/videoseries?list=PL1-a': ['https://www.youtube.com/playlist?list=PL1-a', 'https://music.youtube.com/playlist?list=PL1-a&si=1'],
    'https://embed.tidal.com/tracks/1': ['https://tidal.com/browse/track/1', 'https://tidal.com/track/1/u', 'https://listen.tidal.com/track/1'],
    'https://embed.tidal.com/albums/1': ['https://tidal.com/album/1'],
    'https://widget.deezer.com/widget/auto/album/1': ['https://www.deezer.com/album/1', 'https://www.deezer.com/en/album/1?utm=a', 'https://www.deezer.com/pt-br/album/1'],
    'https://widget.kkbox.com/v1/?id=a-1_b&type=album': ['https://www.kkbox.com/tw/tc/album/a-1_b'],
    'https://music.amazon.co.jp/embed/B0064UPU4G': ['https://music.amazon.co.jp/albums/B0064UPU4G?ref=a'],
  };
  for (const [src, addresses] of Object.entries(ALL)) for (const address of addresses) expect([address, embedOf(address)?.src]).toEqual([address, src]);
  for (const nothing of ['https://y.music.163.com/m/artist?id=1', 'https://music.163.com/song?id=x', 'https://soundcloud.com/ada', 'https://soundcloud.com/ada/tracks', 'https://soundcloud.com/ada/sets', 'https://soundcloud.com/discover/sets/new', 'https://y.qq.com/n/ryqq/playlist/1', 'https://y.qq.com/n/ryqq/albumDetail/2', 'https://i.y.qq.com/v8/playsong.html', 'https://music.apple.com/us/artist/ada/1']) {
    expect([nothing, embedOf(nothing), leadsOn(nothing)]).toEqual([nothing, null, false]);
  }
});

test('podcasts and films, too', () => {
  const ALL: Record<string, string[]> = {
    'https://embed.podcasts.apple.com/us/podcast/rain/id1?i=2': ['https://podcasts.apple.com/us/podcast/rain/id1?i=2&uo=4'],
    'https://embed.podcasts.apple.com/cn/podcast/id1': ['https://podcasts.apple.com/cn/podcast/id1'],
    'https://music.163.com/outchain/player?type=3&id=1&auto=0&height=66': ['https://music.163.com/#/program?id=1', 'https://music.163.com/dj?id=1', 'https://y.music.163.com/m/program?id=1'],
    'https://music.163.com/outchain/player?type=4&id=1&auto=0&height=430': ['https://music.163.com/#/djradio?id=1', 'https://y.music.163.com/m/radio?id=1'],
    'https://m.ximalaya.com/web-support/api/layout/thirdparty-sound?id=2': ['https://www.ximalaya.com/sound/2', 'https://www.ximalaya.com/renwen/1/2', 'https://m.ximalaya.com/renwen/1/2?from=a'],
    'https://v.qq.com/txp/iframe/player.html?vid=a1234567890': ['https://v.qq.com/x/page/a1234567890.html', 'https://v.qq.com/x/cover/mzc00200/a1234567890.html', 'https://m.v.qq.com/x/m/play?cid=b&vid=a1234567890'],
    'https://open.douyin.com/player/video?vid=1234567890123456789&autoplay=0': ['https://www.douyin.com/video/1234567890123456789', 'https://www.douyin.com/discover?modal_id=1234567890123456789', 'https://www.iesdouyin.com/share/video/1234567890123456789/?region=CN'],
    'https://www.tiktok.com/player/v1/1234567890123456789': ['https://www.tiktok.com/@ada.lake/video/1234567890123456789?lang=en', 'https://m.tiktok.com/v/1234567890123456789.html'],
    'https://www.acfun.cn/player/ac12': ['https://www.acfun.cn/v/ac12', 'https://m.acfun.cn/v/?ac=12'],
    'https://embed.ted.com/talks/ada_on_rain': ['https://www.ted.com/talks/ada_on_rain?language=zh-cn'],
    'https://player.bilibili.com/player.html?aid=12&page=2&autoplay=0': ['https://www.bilibili.com/video/av12?p=2'],
  };
  for (const [src, addresses] of Object.entries(ALL)) for (const address of addresses) expect([address, embedOf(address)?.src]).toEqual([address, src]);
  for (const nothing of ['https://podcasts.apple.com/us/browse', 'https://www.ximalaya.com/album/1', 'https://www.ximalaya.com/renwen/1/', 'https://v.qq.com/x/cover/mzc00200.html', 'https://v.qq.com/', 'https://www.douyin.com/user/ada', 'https://www.tiktok.com/@ada', 'https://www.acfun.cn/v/', 'https://www.ted.com/speakers/ada', 'https://www.xiaoyuzhoufm.com/podcast/6013f9f58e2f7ee375cf4216', 'https://ada.bandcamp.com/', 'https://music.amazon.com/artists/B0064UPU4G', 'https://tidal.com/artist/1']) {
    expect([nothing, embedOf(nothing), leadsOn(nothing)]).toEqual([nothing, null, false]);
  }
});

test('a player leads back to a page that has the same one', () => {
  for (const address of ['https://music.163.com/song?id=1', 'https://music.163.com/playlist?id=7', 'https://music.163.com/album?id=7', 'https://i.y.qq.com/v8/playsong.html?songid=97773', 'https://soundcloud.com/ada/rain', 'https://soundcloud.com/ada/sets/storms', 'https://music.apple.com/cn/playlist/rain/pl.abc-1', 'https://music.163.com/program?id=1', 'https://music.163.com/djradio?id=1', 'https://podcasts.apple.com/us/podcast/rain/id1?i=2', 'https://v.qq.com/x/page/a1234567890.html', 'https://www.douyin.com/video/1234567890123456789', 'https://www.ximalaya.com/sound/2', 'https://www.acfun.cn/v/ac12', 'https://www.ted.com/talks/ada_on_rain', 'https://tidal.com/track/1', 'https://www.deezer.com/album/1']) {
    expect(pageOf(embedOf(address)!.src)).toBe(address);
  }
});

test('what the apps copy to be shared is the address in it, and other sentences are sentences', () => {
  expect(sharedIn('分享阿湖的单曲《Rain》: https://163cn.tv/Rain01 (来自@网易云音乐)')).toBe('https://163cn.tv/Rain01');
  expect(sharedIn('分享歌单: Rain https://y.music.163.com/m/playlist?id=7&userid=2(@网易云音乐)')).toBe('https://y.music.163.com/m/playlist?id=7&userid=2');
  expect(sharedIn('阿湖《Rain》\nhttps://c6.y.qq.com/base/fcgi-bin/u?__=Rain01 @QQ音乐')).toBe('https://c6.y.qq.com/base/fcgi-bin/u?__=Rain01');
  expect(sharedIn('【雨 | 阿湖-哔哩哔哩】 https://b23.tv/Rain01')).toBe('https://b23.tv/Rain01');
  expect(sharedIn('5.12 复制打开抖音，看看【阿湖的作品】雨 # 雨天 https://v.douyin.com/Ra-in_01/ a@B.cd 12/05 xyz:/')).toBe('https://v.douyin.com/Ra-in_01/');
  for (const words of ['https://163cn.tv/Rain01', 'I heard https://163cn.tv/Rain01 today', '两首 https://163cn.tv/a https://163cn.tv/b @网易云音乐', '看 https://example.com/ @网易云音乐', `${'雨'.repeat(1000)}https://163cn.tv/a @QQ音乐`]) expect([words, sharedIn(words)]).toEqual([words, null]);
});

const web = (answers: Record<string, Response>) => {
  const asked: string[] = [];
  return { asked, get: (address: string) => { asked.push(address); return Promise.resolve(answers[address] ?? new Response('', { status: 404 })); } };
};
const to = (location: string) => new Response(null, { status: 302, headers: { location } });
const LOOK = 'https://c.y.qq.com/v8/fcg-bin/fcg_play_single_song.fcg?songmid=0039MnYb0qxYhV&format=json';

test('a short address is gone after until it says what it is, and no further', async () => {
  const short = web({ 'https://163cn.tv/Rain01': to('https://y.music.163.com/m/song?id=1&uct2=a') });
  expect((await playerAt(' https://163cn.tv/Rain01 ', short.get))?.attrs.src).toBe(NETEASE);
  expect(short.asked).toEqual(['https://163cn.tv/Rain01']);
  expect((await playerAt('https://on.soundcloud.com/a1', web({ 'https://on.soundcloud.com/a1': to('https://soundcloud.com/ada/rain?si=1') }).get))?.attrs.src).toBe(SOUND);
  // Of QQ Music's own name for a song only its server knows the number.
  const qq = web({ 'https://c6.y.qq.com/base/fcgi-bin/u?__=Rain01': to('https://i.y.qq.com/v8/playsong.html?songmid=0039MnYb0qxYhV&type=0'), [LOOK]: Response.json({ code: 0, data: [{ id: 97773 }] }) });
  expect((await playerAt('https://c6.y.qq.com/base/fcgi-bin/u?__=Rain01', qq.get))?.attrs.src).toBe(QQ);
  for (const address of ['https://y.qq.com/n/ryqq/songDetail/0039MnYb0qxYhV', 'https://y.qq.com/n/yqq/song/0039MnYb0qxYhV.html']) {
    expect((await playerAt(address, web({ [LOOK]: Response.json({ data: [{ id: 97773 }] }) }).get))?.attrs.src).toBe(QQ);
  }
});

test('nobody else is asked, and no answer is no player', async () => {
  const other = web({});
  expect(await playerAt('https://example.com/rain', other.get)).toBeNull();
  expect(await playerAt('nothing', other.get)).toBeNull();
  expect(other.asked).toEqual([]);
  const away = web({ 'https://163cn.tv/a': to('https://example.com/rain'), 'https://163cn.tv/b': to('https://163cn.tv/b') });
  expect(await playerAt('https://163cn.tv/a', away.get)).toBeNull();
  expect(away.asked).toEqual(['https://163cn.tv/a']);
  expect(await playerAt('https://163cn.tv/b', away.get)).toBeNull();
  expect(away.asked).toHaveLength(5);
  for (const said of [Response.json({ data: [] }), Response.json({ data: [{ id: '1&a=b' }] }), new Response('<html>')]) expect(await playerAt('https://y.qq.com/n/ryqq/songDetail/0039MnYb0qxYhV', web({ [LOOK]: said }).get)).toBeNull();
  expect(await playerAt('https://163cn.tv/a', () => Promise.reject(new Error('gone')))).toBeNull();
});

const EPISODE = 'https://www.xiaoyuzhoufm.com/episode/0123456789abcdef01234567';
const episode = (about: object) => new Response(`<meta property="og:image" content="https://a.example/1.jpg"/><meta property="og:image" content="https://a.example/2.jpg"/><script name="schema:podcast-show" type="application/ld+json">${JSON.stringify(about)}</script>`);

test('an episode of Xiaoyuzhou is its sound, with a name that leads there', async () => {
  const about = { name: 'Rain &amp; tea', associatedMedia: { contentUrl: 'https://a.example/rain.m4a' }, partOfSeries: { name: '雨' } };
  const [found, bare] = [web({ [EPISODE]: episode(about) }), web({ [EPISODE]: episode({ ...about, partOfSeries: null }) })];
  expect(await playerAt(`${EPISODE}?s=who-shared-it`, found.get)).toEqual({ type: 'audio', attrs: { src: 'https://a.example/rain.m4a', cover: 'https://a.example/1.jpg' }, content: [{ type: 'text', text: '雨 - Rain & tea', marks: [{ type: 'link', attrs: { href: EPISODE } }] }] });
  // Whoever shared it is not told on.
  expect(found.asked).toEqual([EPISODE]);
  expect(await playerAt(EPISODE, bare.get)).toMatchObject({ content: [{ text: 'Rain & tea' }] });
  for (const wrong of [{}, { ...about, name: '', partOfSeries: {} }, { ...about, associatedMedia: { contentUrl: 'javascript:alert(1)' } }, { ...about, associatedMedia: null }]) expect(await playerAt(EPISODE, web({ [EPISODE]: episode(wrong) }).get)).toBeNull();
  expect(await playerAt(EPISODE, web({ [EPISODE]: new Response('gone') }).get)).toBeNull();
});

test('Bandcamp says the number of a record on its page', async () => {
  const page = (said: string) => web({ 'https://ada.bandcamp.com/album/rain': new Response(`<meta name="bc-page-properties" content="${said.replaceAll('"', '&quot;')}">`) }).get;
  expect((await playerAt('https://ada.bandcamp.com/album/rain?from=a', page('{"item_type":"a","item_id":7}')))?.attrs.src).toBe('https://bandcamp.com/EmbeddedPlayer/album=7/size=large/tracklist=false/artwork=small/');
  expect((await playerAt('https://ada.bandcamp.com/album/rain', page('{"item_type":"t","item_id":7}')))?.attrs.src).toContain('/track=7/');
  for (const wrong of ['{"item_type":"a","item_id":"7/x"}', '{}', '']) expect(await playerAt('https://ada.bandcamp.com/album/rain', page(wrong))).toBeNull();
});
