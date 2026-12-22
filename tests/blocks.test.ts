import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-blocks-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(dist);
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));

const { NEW_BLOCK, troubleIn } = await import('../src/shared/blocks/define.ts');
const { blockIn, blocksOf, draw } = await import('../src/shared/blocks/draw.ts');
const { readBlock, writeBlock } = await import('../src/shared/blocks/file.ts');
const { STARTS } = await import('../src/shared/blocks/starts.ts');
const { frameOf, fromAddress, readLines, writeMark } = await import('../src/shared/blocks/read.ts');
const { safeCss, safeHtml } = await import('../src/shared/blocks/safe.ts');
const { fill, readTemplate, TemplateError } = await import('../src/shared/blocks/template.ts');
const { configFrom } = await import('../src/server/config.ts');
const { openDatabase, start, Folder } = await import('../src/server/machine.ts');
const { Texts } = await import('../src/server/text.ts');
const { checkDirective } = await import('../src/shared/text/directives.ts');
const { markOf } = await import('../src/shared/text/grammar.ts');
type BlockFields = import('../src/shared/blocks/define.ts').BlockFields;

const eatery: BlockFields = {
  ...NEW_BLOCK, name: 'eatery', label: 'Restaurant', about: 'A place to eat.', from: ['https://eat.example.com/at/{id}'],
  fields: [
    { key: 'name', label: 'Name', type: 'text', required: true }, { key: 'score', label: 'Score', type: 'number', min: 1, max: 5 }, { key: 'photo', label: 'Photo', type: 'picture' },
    { key: 'note', label: 'Note', type: 'long' }, { key: 'map', label: 'Map', type: 'link' }, { key: 'id', label: 'Number', type: 'text' }, { key: 'open', label: 'Open', type: 'choice', options: ['noon', 'night'] },
  ],
  template: '{{#if photo}}<img src="{{photo}}" alt="">{{/if}}<h3 class="title">{{name}}</h3><span>{{stars score}}</span><p>{{note}}</p>{{#if map}}<a href="{{map}}">{{host map}}</a>{{/if}}',
  css: '.title { color: teal }', example: '[!eatery name="Ah Po" score=4]',
};
const texts = new Texts([]);
const nodes = (markdown: string) => (texts.piece(markdown).toJSON() as { content: import('@tiptap/core').JSONContent[] }).content;
const none = { directives: {}, code: {} };
const blocks = blocksOf([eatery], none);
const drawnFrom = (markdown: string, from = blocks) => {
  const { inside, ...found } = blockIn(nodes(markdown)[0]!, from)!;
  return draw({ ...found, ...(inside ? { content: [texts.markup(inside)] } : {}) }, from.all.get(found.name)!);
};

test('nothing a template holds can run, load a script or leave its box open', () => {
  const safe = (html: string) => safeHtml(html, 'x-');
  expect(safe('<p onclick="a()" class="a b">hi<script>alert(1)</script></p>')).toBe('<p class="x-a x-b">hi</p>');
  expect(safe('<a href="java&#115;cript:alert(1)">a</a><a href=" java\nscript:x">b</a><a href="data:text/html,x">c</a>')).toBe('<a>a</a><a>b</a><a>c</a>');
  expect(safe('</div></section><div><b>open')).toBe('<div><b>open</b></div>');
  expect(safe('<img src=x onerror=alert(1)><img src="https://a.b/c.png" alt="\'>">')).toBe('<img src="https://a.b/c.png" alt="&#39;&gt;">');
  expect(safe('<svg viewBox="0 0 1 1"><style><img src=x onerror=1></style><path d="M0 0"/></svg>')).toBe('<svg viewBox="0 0 1 1"><path d="M0 0"></path></svg>');
  expect(safe('<iframe src="https://a.b"></iframe><form><input></form><textarea><b></textarea>x')).toBe('x');
  expect(safe('<p style="color:red;position:fixed;background:url(javascript:1);width:1px">x</p>')).toBe('<p style="color:red;width:1px">x</p>');
  expect(safe('1 < 2 & 3 &amp; 4<')).toBe('1 &lt; 2 &amp; 3 &amp; 4&lt;');
  expect(safe('<p <img src=x onerror=1>')).toBe('<p></p>');
  // Long and wrong takes no longer than long and right.
  const began = performance.now();
  safe(`<a ${'a '.repeat(20_000)}"`);
  safe('<'.repeat(20_000));
  safeCss(`${'a{'.repeat(5_000)}`, '.r', 'x-');
  expect(performance.now() - began).toBeLessThan(500);
});

test('styles stay with the block', () => {
  const safe = (css: string) => safeCss(css, '.r', 'x-');
  expect(safe('.a, p > b { color: red }')).toBe('.r .x-a,.r p > b{color:red}');
  expect(safe('& { margin: 0 } &:hover .a { color: red } .dark & .a { color: blue }')).toBe('.r{margin:0}.r:hover .x-a{color:red}.dark .r .x-a{color:blue}');
  for (const css of ['& + p { color: red }', '& ~ .a { color: red }', 'body:has(&) { color: red }', ':is(&, body) { color: red }', '~ p { color: red }', '@import "https://a.b";', '@font-face { font-family: a; src: url(https://a.b) }', '.a { position: fixed }', '.a { background: url(//a.b) }', '.a { background: \\75rl(https://a.b) }']) expect([css, safe(css)]).toEqual([css, '']);
  expect(safe('.a{color:red}</style><script>x</script>')).not.toContain('</');
  expect(safe('<<//style>.a{color:red}')).not.toMatch(/<\S/u);
  expect(safe('.a{b:c}}body{color:red}')).toBe('.r .x-a{b:c}.r body{color:red}');
  expect(safe('@media (width < 600px) { .a { color: red } } @keyframes in { from { opacity: 0 } }')).toBe('@media (width < 600px){.r .x-a{color:red}}@keyframes in{from{opacity:0}}');
  expect(safe('.a { color: red; &:hover { color: blue } b { color: pink } @media (hover) { color: grey } }')).toBe('.r .x-a{color:red}.r .x-a:hover{color:blue}.r .x-a b{color:pink}@media (hover){.r .x-a{color:grey}}');
  expect(safe('.a::before { content: "\\201C"; background: url("https://a.b/c.png") }')).toBe('.r .x-a::before{content:"\\201C";background:url("https://a.b/c.png")}');
});

test('a template fills in, leaves out and repeats, and says where it is wrong', () => {
  expect(fill('{{a}} {{stars n}} {{host link}}', { a: '<b>', n: '3', link: 'https://www.a.b/c' })).toBe('&lt;b&gt; ★★★ a.b');
  expect(fill('{{#if a}}1{{else}}2{{/if}}{{#if not a}}3{{/if}}{{#if b = two}}4{{/if}}{{#if b != two}}5{{/if}}{{#if b in c}}6{{/if}}{{#if d is address}}7{{/if}}', { a: '', b: 'two', c: ['one', 'Two'], d: '/a.png' })).toBe('23467');
  expect(fill('{{#each list}}{{number}}{{it}}{{/each}}{{#each lines}}{{a}}{{b}}{{/each}}', { list: ['x', 'y'], lines: [{ a: 1 }, { a: 2, b: 3 }], b: 'o' })).toBe('1x2y1o23');
  const wrong = (source: string) => { try { readTemplate(source); return null; } catch (error) { return error instanceof TemplateError ? error.line : -1; } };
  expect(['a\n{{b', '{{#if a}}', '\n\n{{/if}}', '{{else}}', '{{#each a}}{{/if}}', '{{a b c}}', '{{#if a is b}}{{/if}}'].map(wrong)).toEqual([2, 1, 3, 1, 1, 1, 1]);
  expect(troubleIn({ ...eatery, template: '{{nme}}\n{{#each stars}}{{it}}{{/each}}' }).map(({ message }) => message)).toEqual(['There is no {{nme}} to fill in', 'There is no {{stars}} to fill in']);
  for (const block of blocks.all.values()) expect([block.name, troubleIn(block)]).toEqual([block.name, []]);
});

test('a mark reads into its fields, and is checked like any other', () => {
  const { html, css, plain } = drawnFrom('[!eatery name="Ah <Po>" score=4 note="Noon only\nCome early" map=https://maps.example.com/1]');
  expect(html).toBe('<div class="ink-block ink-eatery" data-block="eatery" data-fields="{&quot;name&quot;:&quot;Ah &lt;Po&gt;&quot;,&quot;score&quot;:&quot;4&quot;,&quot;note&quot;:&quot;Noon only\\nCome early&quot;,&quot;map&quot;:&quot;https://maps.example.com/1&quot;}">'
    + '<h3 class="eatery-title">Ah &lt;Po&gt;</h3><span>★★★★</span><p>Noon only<br>Come early</p><a href="https://maps.example.com/1">maps.example.com</a></div>');
  expect(css).toEndWith('.ink-eatery .eatery-title{color:teal}');
  expect(plain).toBe('<h3>Ah &lt;Po&gt;</h3>★★★★<p>Noon only<br>Come early</p><a href="https://maps.example.com/1">maps.example.com</a>');
  const says = (text: string) => { const check = checkDirective(text, blocks.grammar); return check.status === 'bad' ? check.message : check.status; };
  expect(['[!eatery]', '[!eatery name=a score=9]', '[!eatery name=a score=0]', '[!eatery name=a open=dawn]', '[!eatery name=a map=x]', '[!eatery nam=a]', '[!eatery name=a score=5]'].map(says))
    .toEqual(['eatery needs name', 'score is too large', 'score cannot be “0”', 'open can only be noon, night', 'map cannot be “x”', 'No nam. Did you mean name?', 'ok']);
  for (const given of [{ a: 'x y', b: 'say "hi"' }, { a: '小林', b: 'https://a.b/?c=d&e=f' }, { a: 'a]b', b: "it's" }]) {
    const check = checkDirective(writeMark('t', given), { t: { kind: 'block', attributes: { a: {}, b: {} } } });
    expect(check).toEqual({ status: 'ok', directive: { name: 't', attributes: given } });
  }
});

test('an address becomes the block it stands for', () => {
  expect(markOf('https://eat.example.com/at/12', blocks.grammar)).toBe('[!eatery id=12]');
  expect(markOf('https://eat.example.com/in/12', blocks.grammar)).toBeNull();
  expect(fromAddress('https://example.com/watch?t=3&v=ab_c', 'https://www.example.com/watch?v={id}')).toEqual({ id: 'ab_c' });
  expect(fromAddress('https://example.com/watch?t=3', 'https://www.example.com/watch?v={id}')).toBeNull();
  expect(fromAddress('https://example.com/e?id=4', 'https://example.com/e?id={id}&start={start}')).toEqual({ id: '4' });
  expect(fromAddress('javascript:1', 'https://example.com/{id}')).toBeNull();
  expect(frameOf('https://a.b/{id}?s={start}&k=', { id: '../c', start: '' })).toBe('https://a.b/..%2Fc?k=');
  const framed = draw({ name: 'film', given: { id: '"><script>' } }, { ...NEW_BLOCK, name: 'film', label: 'Film', frame: 'https://a.b/{id}', fields: [{ key: 'id', label: 'Id', type: 'text' }] });
  expect(framed.html).toContain('src="https://a.b/%22%3E%3Cscript%3E"');
  expect(framed.plain).toBe('<p><a href="https://a.b/%22%3E%3Cscript%3E">Film</a></p>');
});

test('lines know who speaks, what goes on and what is put on them', () => {
  const chat = blocks.all.get('conversation')!;
  const { given, lines } = readLines('@conversation names=off\n@ada [Ada Lovelace] avatar=🐈\nada: see https://a.b/c\n  and this\nada：again\n--- later\n我: ok\n+ ❤️ 👍×2\n+ more words', chat);
  expect(given).toEqual({ names: 'off' });
  expect(lines).toEqual([
    { who: 'ada', text: 'see https://a.b/c\nand this', name: 'Ada Lovelace', avatar: '🐈' }, { who: 'ada', text: 'again', name: 'Ada Lovelace', avatar: '🐈', same: true },
    { rule: true, label: 'later' }, { who: '我', text: 'ok\n+ more words', name: '我', own: true, plus: ['❤️', '👍 2'] },
  ]);
  // With nobody there called `me`, whoever begins is.
  expect(readLines('a: 1\nb: 2', chat).lines.map(({ own }) => own ?? false)).toEqual([true, false]);
  const years = { ...NEW_BLOCK, name: 'years', form: 'lines' as const, line: '{year} {event}', template: '{{#each lines}}<p>{{year}}|{{event}}</p>{{/each}}' };
  expect(drawnFrom('```years\n2012 Began at a desk\n2019 Moved\n```', blocksOf([years], none)).html).toContain('<p>2012|Began at a desk</p><p>2019|Moved</p>');
});

test('a quote gives its title, its last line and all that is between', () => {
  const { html, plain } = drawnFrom('> [!poem] Quiet night [center]\n> Moon**light**\n> frost\n>\n> home\n> — Li Bai');
  expect(html).toContain('<div class="poem-poem poem-center">\n<p class="poem-title">Quiet night</p>\n<div class="poem-verse"><p>Moon<strong>light</strong><br/>frost</p><p>home</p></div>\n<p class="poem-by">— Li Bai</p>');
  expect(plain).toBe('<p><strong>Quiet night</strong></p><p>Moon<strong>light</strong><br/>frost</p><p>home</p><p>— Li Bai</p>');
  const note = { ...NEW_BLOCK, name: 'aside', form: 'quote' as const, fields: [{ key: 'kind', label: 'Kind', type: 'choice' as const, options: ['tip', 'care'] }], template: '<div class="{{kind}}">{{title}}{{content}}</div>' };
  expect(drawnFrom('> [!aside kind=care] Mind\n>\n> - one\n> - two', blocksOf([note], none)).html).toContain('<div class="aside-care">Mind<ul><li><p>one</p></li><li><p>two</p></li></ul></div>');
  // A text that writes the mark of the content does not get it twice.
  expect(drawnFrom('> [!aside] \uE000content\n>\n> x', blocksOf([note], none)).html).toContain('<div>content<p>x</p></div>');
});

// --- On the way out ----------------------------------------------------------------------

const site = Bun.serve({ port: 0, fetch: async (request) => { told.push(await request.json() as Record<string, unknown>); return new Response(); } });
const told: Record<string, unknown>[] = [];
const port = 4791;
const { app, server } = start(configFrom({ directives: { theirs: { kind: 'block', attributes: { id: {} } } }, songSources: [{ key: 'tape', label: 'Tape', address: '^tape:(\\d+)$', lookup: `http://localhost:${port}/none/{id}` }] }, { PORT: String(port), ORIGIN: `http://localhost:${port}`, SITE_HOOK: `http://localhost:${site.port}/hook`, SITE_TOKEN: 'secret' }), { db: openDatabase(':memory:'), dist, ground: new Folder(join(folder, 'media')), times: { every: 40, late: 400 } });
afterAll(() => { void server.stop(true); void site.stop(true); });
const key = app.auth.addAgent('Maker', 'publish')!.key;
const tool = async (name: string, args: object = {}) => {
  const { result } = await (await fetch(`http://localhost:${port}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json() as { result: { content: { text: string }[]; isError?: boolean } };
  return result.isError ? { error: result.content[0]!.text } : JSON.parse(result.content[0]!.text) as Record<string, any>;
};
const read = async (path: string) => ((await (await fetch(`http://localhost:${port}/api/site/${path}`, { headers: { authorization: 'Bearer secret' } })).json()) as { post: { texts: Record<string, { html: string; markdown: string; blocks?: unknown }> } }).post.texts.en!;

test('a block goes away as a file and comes back the same', () => {
  const file = writeBlock(eatery);
  expect(JSON.parse(file)).toMatchObject({ inkstone: 'block', name: 'eatery' });
  // What was left empty is not worth a line.
  expect(file).not.toContain('"frame"');
  expect(readBlock(file)).toEqual(eatery);
  for (const { block } of STARTS) expect(readBlock(writeBlock(block))).toEqual(block);

  const wrong = (set: object) => readBlock(JSON.stringify({ ...JSON.parse(file) as object, ...set }));
  expect(wrong({ inkstone: 'post' })).toBeNull();
  expect(wrong({ template: '{{#if name}}' })).toBeNull();
  expect(wrong({ template: '' })).toBeNull();
  expect(wrong({ fields: 'name' })).toBeNull();
  expect(readBlock('{ "db": [] }')).toBeNull();
  expect(readBlock('not at all')).toBeNull();
});

test('any site gets a block finished, and one that draws it gets it as it was written', async () => {
  app.store.db.query('INSERT INTO songs (key, song, at) VALUES (?, ?, ?)').run('tape:7', JSON.stringify({ id: '7', title: 'Rain & sun', artist: 'Nobody', artwork: 'https://a.b/7.jpg', url: 'https://a.b/7' }), Date.now());
  const made = await tool('save_block', { ...eatery, icon: '🍜' });
  expect(made.error).toBeUndefined();
  expect(made.drawn).toContain('★★★★');
  const begun = await tool('create_post', { title: 'Out to eat', slug: 'out', markdown: [
    'Before', '[!eatery name="Ah Po" score=4]', '[!theirs id=1]', '[!music tape=7]', '> [!poem] Two\n> a\n>\n> [!eatery name=Inner]', '```conversation\nme: hi\n```', '[!eatery name=Last]', ':::callout 💡\nA note\n:::',
  ].join('\n\n') });
  const post = begun.id ?? begun.post;
  expect(await tool('publish_post', { post })).toMatchObject({ published: true });

  const whole = await read('posts/out');
  expect(whole.blocks).toBeUndefined();
  expect(whole.html).toStartWith('<style>.ink-eatery{');
  // The styles of each kind once, however often it is there.
  expect(whole.html.match(/<style>/gu)).toHaveLength(5);
  expect(whole.html).toContain('</style><p>Before</p><div class="ink-block ink-eatery"');
  expect(whole.html).toContain('<p>[!theirs id=1]</p>');
  expect(whole.html).toContain('<b>Rain &amp; sun</b><small>Nobody</small>');
  expect(whole.html).toContain('<h3 class="eatery-title">Inner</h3>');
  expect(whole.html).toContain('.kg-callout-card{');
  expect(whole.markdown).toContain('[!eatery name="Ah Po" score=4]');

  const mixed = await read('posts/out?draws=poem,conversation,cards');
  expect(mixed.html).toContain('<blockquote><p>[!poem] Two<br/>a</p><p>[!eatery name=Inner]</p></blockquote>');
  expect(mixed.html).toContain('<pre><code class="language-conversation">me: hi</code></pre>');
  expect(mixed.html).not.toContain('.kg-callout-card{');
  expect(mixed.html).toContain('<h3 class="eatery-title">Ah Po</h3>');
  const raw = await read('posts/out?draws=*');
  expect(raw.html).not.toContain('<style>');
  expect(raw.html).toContain('<p>[!music tape=7]</p>');
  const plain = await read('posts/out?draws=&plain');
  expect(plain.html).not.toMatch(/<style>|class="(?:ink|eatery|poem)/u);
  expect(plain.html).toContain('<p>Before</p><h3>Ah Po</h3>★★★★');
  expect(plain.html).toContain('<h3>Inner</h3>');

  // Set up once instead of asked for each time.
  expect((await tool('save_space', { space: 'default', draws: ['eatery'] })).draws).toEqual(['eatery']);
  expect((await read('posts/out')).html).toContain('<p>[!eatery name="Ah Po" score=4]</p>');
  await tool('save_space', { space: 'default', draws: [] });

  const page = await (await fetch(`http://localhost:${port}/read/out`)).text();
  expect(page).toContain('<h3 class="eatery-title">Ah Po</h3>');
});

test('what is out keeps its look until it is given the new one', async () => {
  told.length = 0;
  const changed = await tool('save_block', { block: 'eatery', template: '<h2>{{name}}</h2>', css: 'h2 { color: olive }' });
  expect(changed.posts_with_the_old_look).toBe(1);
  expect((await read('posts/out')).html).toContain('<h3 class="eatery-title">Ah Po</h3>');
  expect(await tool('redraw_blocks', { block: 'poem' })).toEqual({ redrawn: 0 });
  expect(await tool('redraw_blocks')).toEqual({ redrawn: 1 });
  const { html } = await read('posts/out');
  expect(html).toContain('<h2>Ah Po</h2></div>');
  // Also where it stands in another one.
  expect(html).toContain('<h2>Inner</h2></div>');
  expect((await read('posts/out?plain')).html).toContain('<h2>Inner</h2>');
  expect(html).toContain('.ink-eatery h2{color:olive}');
  expect(html).not.toContain('teal');
  expect(html).toContain('<p>Before</p><div');
  expect((await read('posts/out?draws=*')).html).toContain('<p>[!eatery name="Ah Po" score=4]</p>');
  expect(await tool('redraw_blocks')).toEqual({ redrawn: 0 });
  await Bun.sleep(30);
  expect(told.map(({ event }) => event)).toEqual(['blocks']);
  // One that is gone leaves what readers have alone.
  expect(await tool('delete', { block: 'eatery' })).toEqual({ deleted: true });
  expect(await tool('redraw_blocks')).toEqual({ redrawn: 0 });
  expect((await read('posts/out')).html).toContain('<h2>Ah Po</h2></div>');
});

test('a definition that will not work is not taken', async () => {
  const wrong = async (set: object) => (await tool('save_block', { name: 'thing', template: '<p>x</p>', ...set })).error;
  expect(await wrong({ name: 'No Good' })).toContain('"name" will not do');
  expect(await wrong({ template: '\n{{#if a}}' })).toBe('template, line 2: {{#if}} is not closed.');
  expect(await wrong({ template: '' })).toContain('template or a frame');
  expect(await wrong({ frame: 'http://a.b' })).toContain('"frame" will not do');
  expect(await wrong({ fields: [{ key: 'a', label: 'A', type: 'text' }, { key: 'a', label: 'B', type: 'text' }] })).toContain('"fields" will not do');
  expect((await tool('save_block', { name: 'thing', template: '<p>x</p>' })).made).toBe('here');
  expect(await wrong({})).toContain('Another one goes by that name');
  // A built-in one can be made over, and comes back when that is deleted.
  expect((await tool('save_block', { block: 'poem', css: '.title { color: red }' })).made).toBe('here');
  expect((await tool('list_blocks', { block: 'poem' })).css).toBe('.title { color: red }');
  await tool('delete', { block: 'poem' });
  expect((await tool('list_blocks', { block: 'poem' })).made).toBe('built in');
  expect(app.store.list('block').map(({ name }) => name)).toEqual(['thing']);
  void Y;
});
