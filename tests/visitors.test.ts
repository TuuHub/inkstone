import { afterAll, expect, setDefaultTimeout, test } from 'bun:test';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-visitors-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(join(dist, 'parts'), { recursive: true });
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));
writeFileSync(join(dist, 'parts/index.json'), JSON.stringify({ react: { gives: ['react', 'react/jsx-runtime', 'react-dom/client'], needs: [] }, recharts: { gives: ['recharts'], needs: ['react'] } }));
writeFileSync(join(dist, 'parts/icons.json'), JSON.stringify({ names: {}, nodes: {} }));
for (const name of ['react', 'recharts']) writeFileSync(join(dist, `parts/${name}.js`), `/* ${name} */`);

const { shared } = await import('../demo/share.ts');
const { elsewhere, onlyTo } = await import('../demo/elsewhere.ts');
const { OLD_POSTS } = await import('../demo/old-blog.ts');
const { Visitors } = await import('../demo/visitors.ts');
const { configFrom } = await import('#core/server/config.ts');
const { pagesFrom } = await import('#core/server/machine.ts');
const { BLOCKS } = await import('#core/shared/protocol.ts');
const { RealSocket } = await import('./fakes.ts');

const real = globalThis.fetch;
const HOUR = 3600_000;
let ahead = 0;
let homes = 0;
const running: { stop(): void }[] = [];
// As where it runs: nobody is asked but whom a test puts here.
onlyTo([], elsewhere);
// Each fills a whole demo first, and one waits its turn sixty times: on a busy machine that takes longer than five seconds.
setDefaultTimeout(60_000);
async function place(limits = {}, home = join(folder, `home-${homes++}`)) {
  const visitors = await Visitors.start(home, configFrom({}, { ORIGIN: 'http://localhost:4798' }), shared(pagesFrom(dist), 'http://localhost:4798'), { addressIn: 'cf-connecting-ip', ...limits }, () => Date.now() + ahead);
  const server = visitors.serve(0);
  const at = `http://localhost:${server.port}`;
  const stop = () => { void server.stop(true); visitors.stop(); };
  running.push({ stop });
  return { visitors, at, home, stop };
}
afterAll(() => { globalThis.fetch = real; for (const { stop } of running) try { stop(); } catch { /* It was stopped by its test. */ } rmSync(folder, { recursive: true, force: true }); });

/** A browser with its cookies. */
function browser(at: string, address: string = crypto.randomUUID()) {
  const jar = new Map<string, string>();
  const ask = async (method: string, path: string, body?: BodyInit | object, headers: Record<string, string> = {}) => {
    const plain = body !== undefined && !(body instanceof Blob);
    const answer = await real(`${at}${path}`, { method, headers: { 'cf-connecting-ip': address, cookie: cookie(), ...headers }, body: plain ? JSON.stringify(body) : body as BodyInit });
    for (const one of answer.headers.getSetCookie()) { const [, name, value] = one.match(/^([^=]+)=([^;]*)/u)!; jar.set(name!, value!); }
    return answer;
  };
  const cookie = () => [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
  /** Comes in through the door, unless they are in already. */
  const me = async (said: object = {}) => await (await ask('POST', '/api/demo', said)).json() as { in?: boolean; demo?: object; person?: { name: string; password: boolean }; error?: string };
  /** What the library is, the titles in it and the names of its tags. */
  const library = () => new Promise<{ db: string; titles: string[]; tags: string[] }>((resolve, reject) => {
    const socket = new RealSocket(`${at.replace('http', 'ws')}/sync`, { headers: { cookie: cookie() } } as unknown as string[]);
    socket.onerror = () => reject(new Error('refused'));
    socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', sync: 0, db: null, blocks: BLOCKS }));
    socket.onmessage = ({ data }) => {
      const message = typeof data === 'string' ? JSON.parse(data) : {};
      if (message.type === 'all') {
        socket.close();
        const names = (of: string, field: 'title' | 'name') => (message.records as { model: string; record: Record<string, string> }[]).filter(({ model }) => model === of).map(({ record }) => record[field]!);
        resolve({ db: message.db, titles: names('post', 'title'), tags: names('tag', 'name') });
      }
    };
  });
  /** What an agent would call the site. */
  const asked = () => new Promise<unknown>((resolve, reject) => {
    const socket = new RealSocket(`${at.replace('http', 'ws')}/sync`, { headers: { cookie: cookie() } } as unknown as string[]);
    socket.onerror = () => reject(new Error('refused'));
    socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', sync: 0, db: null, blocks: BLOCKS }));
    socket.onmessage = ({ data }) => {
      const message = typeof data === 'string' ? JSON.parse(data) : {};
      if (message.type !== 'wants') return;
      socket.close();
      resolve((message.wants as { what: string; given: { name: string } }[]).find(({ what }) => what === 'set_settings')?.given.name);
    };
  });
  return { ask, me, library, asked, jar };
}
const png = (size: number, first = 1) => new Blob([new Uint8Array(size).fill(first)], { type: 'image/png' });

const { visitors, at, home, stop } = await place({ each: 3, code: 1500 });

test('whoever comes is in at once, in a library of their own', async () => {
  const [one, other] = [browser(at), browser(at)];
  expect(await one.me()).toMatchObject({ in: true, demo: { hours: 24, first: 'demo-lake' }, person: { password: true } });
  expect((await other.me()).in).toBe(true);
  const { key } = await (await one.ask('POST', '/api/agents', { name: 'Writer', may: 'publish' })).json() as { key: string };
  const wrote = await one.ask('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'create_post', arguments: { title: 'Only mine', markdown: 'Words' } } }, { authorization: `Bearer ${key}`, cookie: '' });
  expect(await wrote.text()).not.toContain('"isError":true');
  // A script with the same key comes to the same place.
  expect(await (await one.ask('GET', '/v1/list_posts?query=mine', undefined, { authorization: `Bearer ${key}`, cookie: '' })).json()).toMatchObject({ total: 1, posts: [{ title: 'Only mine' }] });
  // And the address of all there is opens for whoever has it, without a cookie, and only with what is theirs.
  const { url } = await (await one.ask('POST', '/v1/export_all', {}, { authorization: `Bearer ${key}`, cookie: '' })).json() as { url: string };
  const zip = await browser(at).ask('GET', new URL(url).pathname);
  expect([zip.status, zip.headers.get('content-type')]).toEqual([200, 'application/zip']);
  expect(new TextDecoder('latin1').decode(await zip.arrayBuffer())).toContain('Only-mine');
  expect((await browser(at).ask('GET', `${new URL(url).pathname}x`)).status).toBe(404);
  const [mine, theirs] = [await one.library(), await other.library()];
  expect(mine.titles).toContain('Only mine');
  expect(theirs.titles).not.toContain('Only mine');
  expect(theirs.titles.length).toBe(mine.titles.length - 1);
  expect(mine.db).not.toBe(theirs.db);
  // Signed out there, they are back in the same one.
  await one.ask('POST', '/api/logout');
  expect(await (await one.ask('GET', '/api/me')).json()).toMatchObject({ in: true });
  expect((await one.library()).db).toBe(mine.db);
});

test('whoever has no copy yet sees what it is, at whatever address of the app they come to', async () => {
  const [one, page] = [browser(at), { accept: 'text/html', 'accept-language': 'zh-CN,zh' }];
  for (const path of ['/', '/p/demo-lake', '/settings']) {
    const answer = await one.ask('GET', path, undefined, page);
    expect([answer.status, await answer.text()]).toEqual([200, expect.stringContaining('开始体验')]);
  }
  expect(await (await one.ask('GET', '/en', undefined, page)).text()).toContain('Try it');
  // What is not the app is as it was.
  expect(await (await one.ask('GET', '/docs/zh/start', undefined, page)).text()).not.toContain('data-go');
  expect((await one.ask('GET', '/api/me')).headers.get('content-type')).toContain('json');
  // Once they are in, it is the app at the same address, and the first page keeps one of its own.
  await one.me();
  const inside = await (await one.ask('GET', '/', undefined, page)).text();
  expect(inside).toContain('<div id="root"></div>');
  expect(inside).not.toContain('data-go');
  expect(await (await one.ask('GET', '/zh', undefined, page)).text()).toContain('data-go');
});

test('what they say at the door is what it goes by', async () => {
  const one = browser(at);
  expect(await one.me({ site: ' 漏雨的地方 ', name: '林一', avatar: '/face/5.svg' })).toMatchObject({ in: true, name: '漏雨的地方', person: { name: '林一', avatar: '/face/5.svg' } });
  const list = await (await one.ask('GET', '/read/')).text();
  expect(list).toContain('漏雨的地方');
  expect(await (await browser(at).ask('GET', '/read/')).text()).not.toContain('漏雨的地方');
  expect(list).toContain('<html lang="zh"');
  // Whoever came in through the English door writes in English, and has the tags in it too.
  const other = browser(at);
  await other.me({ site: 'Leaks', name: 'Ana', avatar: '/face/5.svg', lang: 'en' });
  expect(await (await other.ask('GET', '/read/')).text()).toContain('<html lang="en"');
  expect((await other.library()).tags).toContain('Travel');
  expect((await one.library()).tags).toContain('旅行');
  // The agent has thought of a name for this site.
  expect([await one.asked(), await other.asked()]).toEqual(['漏雨的地方周刊', 'Leaks Weekly']);
  // Whatever else is sent does no harm.
  expect(await browser(at).me({ site: { a: 1 }, name: null, avatar: 'x', lang: 'xx' })).toMatchObject({ in: true, name: 'Inkstone' });
});

test('the demo has its files once for all, and takes none', async () => {
  const [one, other] = [browser(at), browser(at)];
  await one.me(); await other.me();
  const shown = readdirSync(join(home, 'media')).find((name) => name.endsWith('.jpg'))!;
  for (const each of [one, other, browser(at)]) expect((await each.ask('GET', `/media/${shown}`)).status).toBe(200);
  const refused = await one.ask('POST', '/api/media', png(600));
  expect([refused.status, (await refused.json() as { error: string }).error]).toEqual([403, 'demo']);
  expect((await one.ask('POST', '/api/media', png(3 * 1024 * 1024))).status).toBeGreaterThanOrEqual(400);
  // Nothing of the shared files lies in anybody's own folder.
  for (const id of readdirSync(join(home, 'visitors'))) expect(readdirSync(join(home, 'visitors', id, 'media'))).toEqual([]);
});

test('a widget of their own is theirs alone, and there is an end to them', async () => {
  const [one, other] = [browser(at), browser(at)];
  await one.me(); await other.me();
  const page = (n: number) => ({ code: `<!doctype html><p>${n} ${'x'.repeat(500)}</p>`, title: `W${n}` });
  const made = await (await one.ask('POST', '/api/widgets', page(0))).json() as { src: string };
  const path = new URL(made.src).pathname;
  const seen = await one.ask('GET', path);
  expect([seen.status, seen.headers.get('cache-control')]).toEqual([200, 'private, max-age=600']);
  expect((await other.ask('GET', path)).status).toBe(404);
  const loud = console.error; console.error = () => undefined;
  const all = await Promise.all([1, 2, 3, 4, 5].map((n) => one.ask('POST', '/api/widgets', page(n))));
  console.error = loud;
  expect(all.filter(({ status }) => status === 201)).toHaveLength(1);
});

test('without a copy there is the demo to read, and nothing to change', async () => {
  const before = visitors.count;
  const crawler = browser(at);
  expect(await (await crawler.ask('GET', '/read/')).text()).toContain('带爸妈去山里住两天');
  expect((await crawler.ask('GET', '/')).status).toBe(200);
  expect(await (await crawler.ask('GET', '/api/me')).json()).toMatchObject({ in: false, demo: { hours: 24 } });
  for (const [method, path] of [['GET', '/api/agents'], ['POST', '/api/posts/x/publish'], ['POST', '/api/login/password'], ['GET', '/sync'], ['POST', '/oauth/register'], ['POST', '/mcp'], ['GET', '/v1']] as const) expect([path, (await crawler.ask(method, path)).status]).toEqual([path, path.startsWith('/oauth') ? 400 : 401]);
  // Nor can another site have copies made by those who come to it.
  expect((await crawler.ask('POST', '/api/demo', {}, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  expect(visitors.count).toBe(before);
});

test('what somebody writes on the first page is there when they are in, and it is what opens', async () => {
  const one = browser(at);
  const first = await one.me({ lang: 'zh', title: '下雨天的\n汤 ', text: '写给妈妈的 *菜谱*' }) as { demo: { first: string } };
  expect(first.demo.first).not.toBe('demo-lake');
  expect((await one.library()).titles).toContain('下雨天的 汤');
  expect(await (await one.ask('GET', `/api/export/${first.demo.first}?media=0`)).text()).toContain('写给妈妈的 \\*菜谱\\*');
  // Nobody else has it, and whoever writes nothing begins where all begin.
  const other = browser(at);
  expect((await other.me({ lang: 'zh' }) as { demo: { first: string } }).demo.first).toBe('demo-lake');
  expect((await other.library()).titles).not.toContain('下雨天的 汤');
  // Back on the first page, they begin another.
  expect((await one.me({ lang: 'zh', title: '第二锅' }) as { demo: { first: string } }).demo.first).not.toBe(first.demo.first);
  expect((await one.library()).titles).toContain('第二锅');
});

test('a line that somebody puts under the text of the first page stands there when they are in', async () => {
  for (const [lang, before, line, after] of [['zh', '及下船，舟子喃喃曰：', '下次叫上我。', '这篇是写给你试的'], ['en', 'Washing and mending were done out of the house,', 'Next time, take *me*.', 'This page is yours to try.'], ['ja', 'ときどき来たりて友とす。', '次は茶を持ってゆく。', 'このページは自由に試せます']] as const) {
    const one = browser(at);
    expect((await one.me({ lang, line: ` ${line}\n` }) as { demo: { first: string } }).demo.first).toBe('demo-lake');
    const said = await (await one.ask('GET', '/api/export/demo-lake?media=0')).text();
    const places = [before, line.replaceAll('*', '\\*'), after].map((words) => said.indexOf(words));
    expect(places).not.toContain(-1);
    expect(places).toEqual(places.toSorted((a, b) => a - b));
  }
});

test('one address gets only so many', async () => {
  for (let n = 0; n < 3; n++) expect((await browser(at, '2001:db8:1:2:3::1').me()).in).toBe(true);
  expect((await browser(at, '2001:db8:1:2:9::7').me()).error).toBe('full');
  const page = await browser(at, '2001:db8:1:2::1').ask('GET', '/', undefined, { 'sec-fetch-dest': 'document', 'accept-language': 'zh-CN' });
  expect([page.status, (await page.text()).includes('过一会儿再来')]).toEqual([503, true]);
});

test('an address that a visitor names themselves counts for nothing', async () => {
  const bare = await place({ each: 2, addressIn: null });
  for (const right of [true, true, undefined]) expect((await browser(bare.at).me()).in).toBe(right);
});

test('starting over gives the demo as it was, and what was there is gone', async () => {
  const one = browser(at, 'over');
  await one.me();
  const before = await one.library();
  const count = visitors.count;
  for (let n = 0; n < 5; n++) {
    expect((await one.ask('DELETE', '/api/demo')).status).toBe(200);
    expect(visitors.count).toBe(count - 1);
    expect((await one.me()).in).toBe(true);
  }
  expect((await one.library()).db).not.toBe(before.db);
  expect(visitors.count).toBe(count);
  expect(readdirSync(join(home, 'visitors'))).toHaveLength(count);
});

test('a copy outlives a restart, and goes when nobody comes back for a day', async () => {
  const one = browser(at);
  await one.me();
  const mine = await one.library();
  stop();
  const again = await place({}, home);
  const [here, away] = [browser(again.at), browser(again.at)];
  for (const [name, value] of one.jar) here.jar.set(name, value);
  expect((await here.library()).db).toBe(mine.db);
  await away.me();
  const { key } = await (await away.ask('POST', '/api/agents', { name: 'Helper', may: 'write' })).json() as { key: string };
  ahead = 23 * HOUR; await here.me(); again.visitors.sweep();
  ahead = 25 * HOUR; again.visitors.sweep();
  expect(again.visitors.count).toBe(1);
  expect(readdirSync(join(home, 'visitors'))).toHaveLength(1);
  expect((await here.library()).db).toBe(mine.db);
  expect((await away.ask('GET', '/api/agents')).status).toBe(401);
  expect((await away.ask('POST', '/mcp', {}, { authorization: `Bearer ${key}` })).status).toBe(401);
  // Whoever does come back begins again.
  expect((await away.me()).in).toBe(true);
  ahead = 0;
});

test('when it is full, whoever was away longest makes room, but nobody who is here', async () => {
  const small = await place({ visitors: 2, open: 1 });
  const [one, two, three] = [browser(small.at), browser(small.at), browser(small.at)];
  await one.me();
  await two.me();
  expect((await three.me()).error).toBe('full');
  ahead = 2 * HOUR; await two.me();
  expect((await three.me()).in).toBe(true);
  expect((await one.ask('GET', '/api/agents')).status).toBe(401);
  expect((await two.ask('GET', '/api/agents')).status).toBe(200);
  ahead = 0;
});

test('what they write has an end', async () => {
  const small = await place({ writing: 1.5 * 1024 * 1024 });
  const one = browser(small.at);
  await one.me();
  const { key } = await (await one.ask('POST', '/api/agents', { name: 'Flood', may: 'write' })).json() as { key: string };
  const loud = console.error; console.error = () => undefined;
  for (let n = 0; n < 12; n++) await one.ask('POST', '/mcp', { jsonrpc: '2.0', id: n, method: 'tools/call', params: { name: 'create_post', arguments: { title: `Flood ${n}`, markdown: crypto.randomUUID().repeat(5000) } } }, { authorization: `Bearer ${key}` });
  console.error = loud;
  const [id] = readdirSync(join(small.home, 'visitors'));
  expect(Bun.file(join(small.home, 'visitors', id!, 'inkstone.db')).size).toBeLessThanOrEqual(1.5 * 1024 * 1024);
  expect((await browser(small.at).me()).in).toBe(true);
});

test('its address, passed on, brings a picture and a line', async () => {
  const { at } = await place();
  const crawler = browser(at);
  for (const [path, encoding] of [['/', 'gzip'], ['/', 'identity'], ['/p/any', 'gzip']] as const) {
    const answer = await crawler.ask('GET', path, undefined, { 'accept-encoding': encoding });
    expect(answer.headers.get('content-type')).toStartWith('text/html');
    const page = await answer.text();
    expect(page.match(/og:image"/gu)).toHaveLength(1);
    expect(page).toContain('content="http://localhost:4798/card.jpg"');
  }
  const picture = await crawler.ask('GET', '/card.jpg');
  const bytes = Buffer.from(await picture.arrayBuffer());
  // How large it is stands where its lines begin.
  const lines = bytes.indexOf(Buffer.from([0xFF, 0xC0]));
  expect([picture.status, picture.headers.get('content-type'), bytes.readUInt16BE(lines + 7), bytes.readUInt16BE(lines + 5)]).toEqual([200, 'image/jpeg', 2400, 1260]);
  // Whoever passed it on before asks for the picture that there was then.
  const before = await real(`${at}/share.png`, { redirect: 'manual' });
  expect([before.status, before.headers.get('location')]).toEqual([301, '/card.jpg']);
  // A post read there has a card of its own.
  expect(await (await crawler.ask('GET', '/read/')).text()).not.toContain('/card.jpg');
});

test('in each language the first page says what it is to whoever looks for it, and a line worth reading to whoever is sent it', async () => {
  const site = 'http://localhost:4798';
  const crawler = browser((await place()).at);
  /** How wide it is in a list of results: letters of Chinese and Japanese are twice as wide. */
  const wide = (text: string) => [...text].reduce((sum, letter) => sum + (letter.codePointAt(0)! > 0x2E7F ? 2 : 1), 0);
  const seen = new Set<string>();
  for (const [tongue, locale, says] of [['en', 'en_US', /open-source.*notes|notes.*open-source/iu], ['zh', 'zh_CN', /开源.*笔记|笔记.*开源/u], ['ja', 'ja_JP', /オープンソース.*ノート|ノート.*オープンソース/u]] as const) {
    const page = await (await crawler.ask('GET', `/${tongue}`)).text();
    const meta = (name: string) => new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`, 'u').exec(page)?.[1] ?? '';
    const title = /<title>([^<]*)</u.exec(page)![1]!;
    const about = meta('description');
    expect(title).toStartWith('Inkstone - ');
    expect(`${title} ${about}`).toMatch(says);
    // As much as a result has room for, and not half of it.
    expect(wide(title)).toBeLessThanOrEqual(62);
    expect(wide(about)).toBeGreaterThan(100);
    expect(wide(about)).toBeLessThanOrEqual(166);
    // Under the picture the name of the site stands already, and there is room for two lines.
    expect(meta('og:title')).not.toContain('Inkstone');
    expect(wide(meta('og:title'))).toBeLessThanOrEqual(40);
    expect(wide(meta('og:description'))).toBeLessThanOrEqual(125);
    expect([meta('og:locale'), meta('og:image'), meta('og:url')]).toEqual([locale, `${site}/card.jpg`, `${site}/${tongue}`]);
    expect(meta('og:image:alt').length).toBeGreaterThan(8);
    for (const text of [title, about, meta('og:title'), meta('og:description'), meta('og:image:alt')]) { expect(seen.has(text), text).toBe(false); seen.add(text); }
    const [, app] = (JSON.parse(/ld\+json">(.*?)<\/script>/u.exec(page)![1]!) as { '@graph': { featureList: string[]; inLanguage: string }[] })['@graph'];
    expect(app!.inLanguage).toBe(tongue);
    expect(app!.featureList.length).toBeGreaterThan(12);
    for (const feature of app!.featureList) expect(page).toContain(feature);
  }
  // Each address of it names the same page in the others.
  const map = await (await crawler.ask('GET', '/sitemap.xml')).text();
  for (const path of ['/', '/en', '/zh', '/ja', '/privacy/ja']) expect(new RegExp(`<loc>${site}${path}</loc>(?:<xhtml:link [^>]*/>){4}</url>`, 'u').test(map), path).toBe(true);
});

test('a search engine finds the first page and the manual in both languages, and nothing else', async () => {
  const site = 'http://localhost:4798';
  const crawler = browser((await place()).at);
  const read = async (path: string, headers = {}) => {
    const answer = await crawler.ask('GET', path, undefined, headers);
    const page = await answer.text();
    const one = (pattern: RegExp) => pattern.exec(page)?.[1];
    return { page, left: /name="robots" content="noindex"/u.test(page) || answer.headers.get('x-robots-tag') === 'noindex', lang: one(/<html lang="(\w+)"/u), title: one(/<title>([^<]*)</u), at: one(/rel="canonical" href="([^"]*)"/u), facts: one(/ld\+json">(.*?)<\/script>/u) };
  };
  expect(await read('/')).toMatchObject({ left: false, lang: 'en', title: 'Inkstone - Open-source writing workspace for humans and AI', at: `${site}/` });
  expect(await read('/', { 'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8' })).toMatchObject({ lang: 'zh', at: `${site}/` });
  const astro = await read('/docs/astro');
  expect(astro).toMatchObject({ left: false, lang: 'en', title: 'Publish to Astro - Inkstone docs', at: `${site}/docs/astro` });
  expect(astro.page).toContain('<h1 id="publish-to-astro" class="title">');
  expect(astro.page).toContain(`hreflang="zh" href="${site}/docs/zh/astro"`);
  expect(JSON.parse(astro.facts!)['@graph']).toHaveLength(3);
  expect(await read('/docs/zh/astro')).toMatchObject({ lang: 'zh', at: `${site}/docs/zh/astro` });
  // The browser may know better which language it is to be, but only where the address does not say one.
  const guessed = /<html [^>]*data-tongues="en zh ja"/u;
  expect([astro.page, (await read('/docs/en/astro')).page, (await read('/settings')).page].map((page) => guessed.test(page))).toEqual([true, false, false]);
  // There is no manual in Japanese: the text is the English one, and what stands around it is not.
  for (const japanese of [await read('/docs/astro', { 'accept-language': 'ja' }), await read('/docs/ja/astro')]) {
    expect(japanese).toMatchObject({ lang: 'ja', at: `${site}/docs/astro` });
    expect(japanese.page).toContain('data-of="en/astro"');
    expect(japanese.page).toContain('Inkstoneドキュメント');
  }
  // Who chose another language than their browser's is known by it the next time, and only in the manual.
  expect((await read('/docs/astro', { cookie: 'a=b; tongue=zh' })).lang).toBe('zh');
  expect((await read('/docs/en/astro', { cookie: 'tongue=zh' })).lang).toBe('en');
  expect((await read('/', { cookie: 'tongue=zh' })).lang).toBe('en');
  // It is all there, and the rest of the app is not asked for.
  expect(astro.page).toContain('data-of="en/astro"');
  expect(astro.page).not.toMatch(/rel="(?:prefetch|later)"/u);
  expect((await read('/docs/start')).page).toContain('<kbd>Ctrl K</kbd>');
  expect((await read('/docs/start', { 'user-agent': 'Mozilla/5.0 (Macintosh)' })).page).toContain('<kbd>⌘K</kbd>');
  expect((await read('/docs')).at).toBe(`${site}/docs/start`);
  // The policy speaks the reader's language, and runs none of the app.
  const policy = await read('/privacy', { 'accept-language': 'zh-CN' });
  expect(policy).toMatchObject({ left: false, lang: 'zh', title: '隐私政策 - Inkstone', at: `${site}/privacy/zh` });
  expect(policy.page).not.toMatch(/type="module"|id="root"/u);
  expect(await read('/privacy/en', { 'accept-language': 'zh-CN' })).toMatchObject({ lang: 'en', title: 'Privacy policy - Inkstone', at: `${site}/privacy/en` });
  for (const path of ['/p/any', '/settings', '/docs/none', '/read/']) expect([path, (await read(path)).left]).toEqual([path, true]);

  expect(await (await crawler.ask('GET', '/robots.txt')).text()).toContain(`Sitemap: ${site}/sitemap.xml`);
  const listed = [...(await (await crawler.ask('GET', '/sitemap.xml')).text()).matchAll(/<loc>([^<]*)<\/loc>/gu)].map(([, at]) => at!);
  expect(listed.length).toBeGreaterThan(20);
  for (const at of listed) expect((await read(at.slice(site.length))).at).toBe(at);
  // What a visitor writes is theirs.
  await crawler.me();
  expect((await crawler.ask('GET', '/read/')).headers.get('x-robots-tag')).toBe('noindex');
});

test('what a visitor publishes goes live in their own copy', async () => {
  const here = await place();
  const before = globalThis.fetch;
  onlyTo([], here.visitors.look);
  try {
    const one = browser(here.at);
    await one.me();
    const { key } = await (await one.ask('POST', '/api/agents', { name: 'Writer', may: 'publish' })).json() as { key: string };
    const call = async (name: string, args: object) => JSON.parse((await (await one.ask('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { authorization: `Bearer ${key}`, cookie: '' })).json() as { result: { content: { text: string }[] } }).result.content[0]!.text);
    const { id } = await call('create_post', { title: 'Mine', slug: 'mine-alone', markdown: 'Words' });
    await call('publish_post', { post: id });
    let state = '';
    for (let n = 0; n < 40 && state !== 'live'; n++) { await Bun.sleep(100); state = (await call('release_status', { post: id })).state; }
    expect(state).toBe('live');
    expect((await browser(here.at).ask('GET', '/read/mine-alone')).status).toBe(404);
    await expect(fetch('http://localhost:4798/read/mine-alone')).rejects.toThrow('does not ask');
  } finally { globalThis.fetch = before; }
});

test('the server asks only whom it knows', async () => {
  const before = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (input: string) => { asked.push(String(input)); return new Response('ok'); }) as unknown as typeof fetch;
  try {
    onlyTo(['itunes.apple.com']);
    for (const address of ['http://169.254.169.254/latest', 'http://itunes.apple.com/', 'https://itunes.apple.com.example.com/', 'http://localhost:4680/']) await expect(fetch(address)).rejects.toThrow('does not ask');
    await fetch('https://itunes.apple.com/search');
    expect(asked).toEqual(['https://itunes.apple.com/search']);
  } finally { globalThis.fetch = before; }
  expect(existsSync(folder)).toBe(true);
});

// --- What costs money or leads elsewhere, all the same ---------------------------

const soon = async (true_: () => Promise<unknown>) => { for (let n = 0; n < 60; n += 1) { if (await true_()) return; await Bun.sleep(50); } throw new Error('It never was'); };

test('posts are read out, from what was made ahead', async () => {
  const { at } = await place();
  const one = browser(at);
  await one.me();
  const of = async (body: string) => await (await one.ask('GET', `/api/speech/of/${body}`)).json();
  expect(await (await one.ask('GET', '/api/speech')).json()).toMatchObject({ ready: true, choice: { maker: 'custom' } });
  for (const body of ['demo-trip', 'demo-trip:en']) expect(await of(body)).toMatchObject({ left: { parts: 0 }, readers: 'same', trouble: null });
  const { url, seconds } = (await of('demo-trip')).whole;
  expect(seconds).toBeGreaterThan(60);
  expect((await one.ask('GET', url)).headers.get('content-type')).toBe('audio/mpeg');
  expect(await (await one.ask('GET', '/read/two-days-in-the-hills')).text()).toContain(url);

  // Not made yet, until somebody wants it.
  expect((await of('demo-recipe')).whole).toBeNull();
  await one.ask('POST', '/api/speech/of/demo-recipe', {});
  await soon(async () => (await of('demo-recipe')).whole);
  expect((await one.ask('GET', (await of('demo-recipe')).whole.url)).status).toBe(200);
  // Of words that are not the demo's there is none, and it says so.
  const [, { source }] = (await of('demo-recipe')).parts;
  await one.ask('PATCH', '/api/speech/of/demo-recipe', { part: { at: 1, source, own: 'Something else' } });
  await one.ask('POST', '/api/speech/of/demo-recipe', {});
  await soon(async () => (await of('demo-recipe')).trouble?.kind === 'demo');
  expect((await one.ask('POST', '/api/speech/tries', { text: '你饿不饿？我煮碗面给你吃。' })).status).toBe(201);
  const key = await one.ask('PUT', '/api/speech/key/gemini', { key: 'secret' });
  expect([key.status, await key.json()]).toEqual([403, { error: 'demo' }]);
  const photos = await one.ask('PUT', '/api/photos/key', { key: 'secret' });
  expect([photos.status, await photos.json()]).toEqual([403, { error: 'demo' }]);
});

test('an old blog can be brought over, in the language of the library, and no other site is asked', async () => {
  const { at } = await place();
  for (const [lang, name] of [['zh', '雨量日记'], ['en', 'Rain Diary']] as const) {
    const one = browser(at);
    const { site } = (await one.me({ lang })).demo as { site: string };
    const found = await (await one.ask('POST', '/api/sites/look', { address: `https://${site}/` })).json();
    expect(found).toMatchObject({ name, generator: 'WordPress' });
    let [posts, { next }] = [found.feed as string, found];
    while (next) {
      const page = await (await one.ask('POST', '/api/sites/feed', { address: next })).json();
      posts += page.feed ?? '';
      next = page.next;
    }
    expect(new Set(posts.match(/<link>[^<]+\/<\/link>/gu)).size).toBe(OLD_POSTS);
    expect(posts.includes('量杯')).toBe(lang === 'zh');
    expect((await one.ask('POST', '/api/sites/look', { address: 'https://www.example.org/' })).status).toBe(404);
  }
});

test('there are copies of a library, and not many', async () => {
  const { at, home, visitors } = await place();
  const one = browser(at);
  await one.me();
  const copies = async () => (await (await one.ask('GET', '/api/backups')).json()).copies as { name: string }[];
  const [first] = await copies();
  expect(Buffer.from(await (await one.ask('GET', `/api/backups/${first!.name}`)).bytes()).toString('latin1')).toStartWith('SQLite format 3');
  try {
    for (let day = 0; day < 4; day += 1) { ahead += 23.9 * HOUR; await one.ask('GET', '/api/me'); visitors.sweep(); }
    expect(await copies()).toHaveLength(2);
    expect(readdirSync(join(home, 'visitors', readdirSync(join(home, 'visitors'))[0]!, 'backups'))).toHaveLength(2);
  } finally { ahead = 0; }
});

test('a drive is played, and going back is not', async () => {
  const { at } = await place();
  const one = browser(at);
  await one.me();
  const now = async () => (await (await one.ask('GET', '/api/backups')).json()) as { keep: number; drive: { busy: object | null; copies: { id: string }[]; kinds: string[] } };
  expect((await now()).drive.kinds).toEqual(['dropbox', 'onedrive']);
  expect(await (await one.ask('POST', '/api/drive/sign-in', { kind: 'dropbox' })).json()).toMatchObject({ address: null });
  expect(await (await one.ask('PUT', '/api/drive', { kind: 'dropbox' })).json()).toMatchObject({ key: expect.any(String), drive: { drive: { kind: 'dropbox' } } });
  expect((await one.ask('PUT', '/api/drive', { kind: 'webdav', address: 'http://127.0.0.1' })).status).toBe(400);
  await one.ask('POST', '/api/drive/copies');
  await soon(async () => (await now()).drive.copies.length === 1);
  // What was chosen lies in the library itself, so it goes back too.
  await one.ask('PATCH', '/api/backups', { keep: 3 });
  await one.ask('POST', `/api/drive/copies/${(await now()).drive.copies[0]!.id}/restore`);
  await soon(async () => (await now()).keep === 14);
  expect((await now()).drive.copies).toHaveLength(1);
});

test('a post goes out at its time, also when nobody is there', async () => {
  const { at, visitors } = await place();
  const one = browser(at);
  await one.me();
  expect((await one.ask('POST', '/api/posts/demo-books/schedule', { at: new Date(Date.now() + 1200).toISOString() })).status).toBe(200);
  await Bun.sleep(1300);
  try {
    // Long enough for it to be closed, and not for it to be deleted.
    ahead = HOUR;
    visitors.sweep();
    await visitors.keepTime();
  } finally { ahead = 0; }
  expect((await one.ask('GET', '/read/books-this-year')).status).toBe(200);
});

test('a search for a picture finds those of the demo', async () => {
  const { at } = await place();
  const one = browser(at);
  await one.me();
  const find = async (words: string) => (await (await one.ask('GET', `/api/photos?q=${encodeURIComponent(words)}`)).json()).photos as { src: string; by: { name: string } }[];
  expect((await find('')).length).toBeGreaterThan(10);
  const [cat, ...others] = await find('猫');
  expect(others).toEqual([]);
  expect(cat!.by.name).toBe('Martin Koloski');
  expect((await one.ask('GET', new URL(cat!.src).pathname)).status).toBe(200);
});

test('somebody hears of a post, and a repository is given it', async () => {
  const { at } = await place();
  const one = browser(at);
  await one.me();
  const { sites } = await (await one.ask('GET', '/api/sites')).json() as { sites: { space: string; outlet: { address: string } | null; notices: { id: string }[] }[] };
  const told = sites.find(({ notices }) => notices.length)!;
  expect(await (await one.ask('POST', `/api/sites/${told.space}/notices/${told.notices[0]!.id}/test`)).json()).toEqual({ trouble: null });
  const given = sites.find(({ outlet }) => outlet)!;
  expect(await (await one.ask('POST', `/api/sites/${given.space}/outlet`)).json()).toEqual({ sent: 1, error: null });
  // Any other is not asked.
  const other = await (await one.ask('POST', `/api/sites/${told.space}/notices`, { url: 'http://169.254.169.254/' })).json() as { id: string };
  expect(await (await one.ask('POST', `/api/sites/${told.space}/notices/${other.id}/test`)).json()).toEqual({ trouble: 'No response' });
});

test('a program signs in to the copy of whoever says yes', async () => {
  const { at } = await place();
  const [one, program] = [browser(at), browser(at)];
  await one.me();
  await browser(at).me();
  const turned = await program.ask('POST', '/mcp', {});
  expect(turned.status).toBe(401);
  expect(turned.headers.get('www-authenticate')).toContain('/.well-known/oauth-protected-resource');
  const about = await (await program.ask('GET', '/.well-known/oauth-authorization-server')).json();
  expect(about.client_id_metadata_document_supported).toBe(false);
  const back = 'http://localhost:3333/back';
  const { client_id } = await (await program.ask('POST', '/oauth/register', { client_name: 'Kettle', redirect_uris: [back] })).json();
  const verifier = 'v'.repeat(50);
  const asked = { client_id, redirect_uri: back, response_type: 'code', code_challenge_method: 'S256', code_challenge: new Bun.CryptoHasher('sha256').update(verifier).digest('base64url') };
  expect(await (await one.ask('POST', '/api/oauth/look', { asked })).json()).toMatchObject({ name: 'Kettle' });
  const { to } = await (await one.ask('POST', '/api/oauth/allow', { asked, name: 'Kettle', may: 'write', spaces: null })).json();
  const token = async (given: Record<string, string>) => await (await program.ask('POST', '/oauth/token', new Blob([new URLSearchParams({ client_id, ...given }).toString()], { type: 'application/x-www-form-urlencoded' }))).json();
  const first = await token({ grant_type: 'authorization_code', code: new URL(to).searchParams.get('code')!, redirect_uri: back, code_verifier: verifier });
  const { access_token } = await token({ grant_type: 'refresh_token', refresh_token: first.refresh_token });
  for (const key of [first.access_token, access_token]) {
    const answer = await (await program.ask('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { authorization: `Bearer ${key}` })).json();
    expect(answer.result.tools.length).toBeGreaterThan(5);
  }
  expect((await (await one.ask('GET', '/api/agents')).json()).agents.map(({ name }: { name: string }) => name)).toContain('Kettle');
  expect(await token({ grant_type: 'refresh_token', refresh_token: 'made-up' })).toMatchObject({ error: 'invalid_grant' });
});

test('a post is taken away as a file, also by whoever only has the address', async () => {
  const { at } = await place();
  const one = browser(at);
  await one.me();
  for (const as of ['word', 'pdf']) expect((await one.ask('GET', `/api/export/demo-trip?as=${as}`)).status).toBe(200);
  const { key } = await (await one.ask('POST', '/api/agents', { name: 'Kettle', may: 'read' })).json();
  const said = await (await browser(at).ask('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'read', arguments: { post: 'demo-trip', as: 'word' } } }, { authorization: `Bearer ${key}` })).json();
  const { url } = JSON.parse(said.result.content[0].text) as { url: string };
  const answer = await browser(at).ask('GET', new URL(url).pathname + new URL(url).search);
  expect(answer.status).toBe(200);
  expect(answer.headers.get('content-type')).toContain('wordprocessingml');
});

test('a link to one text opens it for others, and nothing else', async () => {
  const { at } = await place();
  const [one, other, stranger] = [browser(at), browser(at), browser(at)];
  await one.me(); await other.me();
  const { key } = await (await one.ask('POST', '/api/agents', { name: 'Writer', may: 'publish' })).json() as { key: string };
  const { id } = await (await one.ask('POST', '/v1/create_post', { title: 'Lent out', markdown: 'Only this' }, { authorization: `Bearer ${key}`, cookie: '' })).json() as { id: string };
  const share = async (open: boolean) => (await (await one.ask('POST', `/api/posts/${id}/share`, { open })).json() as { shared: { key: string } | null }).shared;
  const link = (await share(true))!.key;
  for (const reader of [stranger, other]) {
    expect(await (await reader.ask('GET', `/n/${link}`)).text()).toContain('Lent out');
    const note = await (await reader.ask('GET', `/api/note/${link}`)).text();
    expect(note).toContain('Only this');
    expect(await (await reader.ask('GET', '/v1/list_posts')).json()).toMatchObject({ error: 'key' });
  }
  expect(await (await one.ask('GET', `/api/note/${link}`)).json()).toEqual({ to: { post: id } });
  // A guest who says something says it there.
  expect((await stranger.ask('POST', `/api/note/${link}/remarks`, { id: crypto.randomUUID(), name: 'Guest', text: 'Well said' })).status).toBe(201);
  expect(await (await other.ask('GET', `/api/note/${link}`)).text()).toContain('Well said');
  // A widget of theirs is seen in its frame, never as a page of its own.
  const { src } = await (await one.ask('POST', '/api/widgets', { code: '<!doctype html><p>mine</p>', title: 'W' })).json() as { src: string };
  const seen = async (to: string) => (await stranger.ask('GET', new URL(src).pathname.replace('/media/', '/widget/'), undefined, { 'sec-fetch-dest': to, 'sec-fetch-site': to === 'iframe' ? 'same-origin' : 'none' })).status;
  expect([await seen('iframe'), await seen('document')]).toEqual([200, 404]);
  // Nobody comes in to write here: a browser is in one copy, which is its own.
  for (const way of ['ask', 'join']) expect(await (await stranger.ask('POST', `/api/note/${link}/${way}`, { name: 'Guest' })).json()).toEqual({ error: 'demo' });
  await share(false);
  expect((await stranger.ask('GET', `/api/note/${link}`)).status).toBe(403);
  // The same for a whole space, page after page.
  const { shared } = await (await one.ask('POST', '/api/spaces/demo-guide/share', { open: true })).json() as { shared: { key: string } };
  const { pages } = await (await stranger.ask('GET', `/api/note/${shared.key}`)).json() as { pages: { id: string }[] };
  expect(pages.length).toBeGreaterThan(3);
  expect((await stranger.ask('GET', `/n/${shared.key}/${pages[3]!.id}`)).status).toBe(200);
  // And with a code.
  const locked = await (await one.ask('POST', '/api/spaces/demo-guide/share', { open: true, code: true })).json() as { shared: { code: string } };
  expect((await stranger.ask('GET', `/api/note/${shared.key}`)).status).toBe(403);
  const pass = (await stranger.ask('POST', `/api/note/${shared.key}/open`, { code: locked.shared.code })).headers.get('set-cookie')!.split(';')[0]!;
  expect((await stranger.ask('GET', `/api/note/${shared.key}`, undefined, { cookie: pass })).status).toBe(200);
});

test('whoever only looked makes room before whoever wrote, and waits for nobody', async () => {
  const small = await place({ visitors: 2 });
  const [wrote, looked, next, last] = [browser(small.at), browser(small.at), browser(small.at), browser(small.at)];
  await wrote.me();
  await wrote.ask('POST', '/api/agents', { name: 'Writer', may: 'read' });
  await looked.me();
  try {
    ahead = 11 * 60_000;
    expect((await next.me()).in).toBe(true);
    expect((await looked.ask('GET', '/api/agents')).status).toBe(401);
    expect((await wrote.ask('GET', '/api/agents')).status).toBe(200);
    expect((await last.me()).error).toBe('full');
    const page = await last.ask('GET', '/', undefined, { 'sec-fetch-dest': 'document' });
    expect([page.status, (await page.text()).includes('http-equiv="refresh"')]).toEqual([503, true]);
    expect((await last.ask('GET', '/docs', undefined, { 'sec-fetch-dest': 'document' })).status).toBe(200);
  } finally { ahead = 0; }
});

test('one who asks for too much waits, and the others do not', async () => {
  const { at } = await place();
  const [greedy, other] = [browser(at), browser(at)];
  await greedy.me(); await other.me();
  const { key } = await (await greedy.ask('POST', '/api/agents', { name: 'Writer', may: 'write' })).json() as { key: string };
  const all = Promise.all(Array.from({ length: 240 }, async () => (await greedy.ask('POST', '/v1/create_post', { title: 'Long', markdown: 'Word\n\n'.repeat(1000) }, { authorization: `Bearer ${key}`, cookie: '' })).status));
  await Bun.sleep(300);
  const began = performance.now();
  expect((await other.ask('GET', '/read/')).status).toBe(200);
  expect(performance.now() - began).toBeLessThan(1000);
  expect(new Set(await all)).toEqual(new Set([200, 429]));
  // A photo is no heavy text: it is told what is the matter.
  for (const path of ['/api/media', '/api/account/picture']) {
    const photo = await greedy.ask('POST', path, '*'.repeat(100_000), { 'content-type': 'image/webp' });
    expect([photo.status, await photo.json()]).toEqual([403, { error: 'demo' }]);
  }
  expect((await greedy.ask('POST', '/v1/create_post', { title: 'Stars', markdown: '*a '.repeat(4000) }, { authorization: `Bearer ${key}`, cookie: '' })).status).toBe(413);
  // They wait on purpose, for as long as the machine is slow.
}, 30_000);
