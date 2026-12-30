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
  };
  for (const [src, addresses] of Object.entries(ALL)) for (const address of addresses) expect([address, embedOf(address)?.src]).toEqual([address, src]);
  for (const nothing of ['https://y.music.163.com/m/artist?id=1', 'https://music.163.com/song?id=x', 'https://soundcloud.com/ada', 'https://soundcloud.com/ada/tracks', 'https://soundcloud.com/ada/sets', 'https://soundcloud.com/discover/sets/new', 'https://y.qq.com/n/ryqq/playlist/1', 'https://y.qq.com/n/ryqq/albumDetail/2', 'https://i.y.qq.com/v8/playsong.html', 'https://music.apple.com/us/artist/ada/1']) {
    expect([nothing, embedOf(nothing), leadsOn(nothing)]).toEqual([nothing, null, false]);
  }
});

test('a player leads back to a page that has the same one', () => {
  for (const address of ['https://music.163.com/song?id=1', 'https://music.163.com/playlist?id=7', 'https://music.163.com/album?id=7', 'https://i.y.qq.com/v8/playsong.html?songid=97773', 'https://soundcloud.com/ada/rain', 'https://soundcloud.com/ada/sets/storms', 'https://music.apple.com/cn/playlist/rain/pl.abc-1']) {
    expect(pageOf(embedOf(address)!.src)).toBe(address);
  }
});

test('what the apps copy to be shared is the address in it, and other sentences are sentences', () => {
  expect(sharedIn('分享阿湖的单曲《Rain》: https://163cn.tv/Rain01 (来自@网易云音乐)')).toBe('https://163cn.tv/Rain01');
  expect(sharedIn('分享歌单: Rain https://y.music.163.com/m/playlist?id=7&userid=2(@网易云音乐)')).toBe('https://y.music.163.com/m/playlist?id=7&userid=2');
  expect(sharedIn('阿湖《Rain》\nhttps://c6.y.qq.com/base/fcgi-bin/u?__=Rain01 @QQ音乐')).toBe('https://c6.y.qq.com/base/fcgi-bin/u?__=Rain01');
  for (const words of ['https://163cn.tv/Rain01', 'I heard https://163cn.tv/Rain01 today', '两首 https://163cn.tv/a https://163cn.tv/b @网易云音乐', '看 https://example.com/ @网易云音乐', `${'雨'.repeat(500)}https://163cn.tv/a @QQ音乐`]) expect([words, sharedIn(words)]).toEqual([words, null]);
});

const web = (answers: Record<string, Response>) => {
  const asked: string[] = [];
  return { asked, get: (address: string) => { asked.push(address); return Promise.resolve(answers[address] ?? new Response('', { status: 404 })); } };
};
const to = (location: string) => new Response(null, { status: 302, headers: { location } });
const LOOK = 'https://c.y.qq.com/v8/fcg-bin/fcg_play_single_song.fcg?songmid=0039MnYb0qxYhV&format=json';

test('a short address is gone after until it says what it is, and no further', async () => {
  const short = web({ 'https://163cn.tv/Rain01': to('https://y.music.163.com/m/song?id=1&uct2=a') });
  expect((await playerAt(' https://163cn.tv/Rain01 ', short.get))?.src).toBe(NETEASE);
  expect(short.asked).toEqual(['https://163cn.tv/Rain01']);
  expect((await playerAt('https://on.soundcloud.com/a1', web({ 'https://on.soundcloud.com/a1': to('https://soundcloud.com/ada/rain?si=1') }).get))?.src).toBe(SOUND);
  // Of QQ Music's own name for a song only its server knows the number.
  const qq = web({ 'https://c6.y.qq.com/base/fcgi-bin/u?__=Rain01': to('https://i.y.qq.com/v8/playsong.html?songmid=0039MnYb0qxYhV&type=0'), [LOOK]: Response.json({ code: 0, data: [{ id: 97773 }] }) });
  expect((await playerAt('https://c6.y.qq.com/base/fcgi-bin/u?__=Rain01', qq.get))?.src).toBe(QQ);
  for (const address of ['https://y.qq.com/n/ryqq/songDetail/0039MnYb0qxYhV', 'https://y.qq.com/n/yqq/song/0039MnYb0qxYhV.html']) {
    expect((await playerAt(address, web({ [LOOK]: Response.json({ data: [{ id: 97773 }] }) }).get))?.src).toBe(QQ);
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
