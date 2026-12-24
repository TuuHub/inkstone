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

const { NEW_BLOCK, troubleIn } = await import('#core/shared/blocks/define.ts');
const { blockIn, blocksOf, draw } = await import('#core/shared/blocks/draw.ts');
const { builtIn } = await import('#core/shared/blocks/builtin.ts');
const { readBlock, takeBlock, writeBlock } = await import('#core/shared/blocks/file.ts');
const { STARTS } = await import('#core/shared/blocks/starts.ts');
const { frameOf, readLines } = await import('#core/shared/blocks/read.ts');
const { fromAddress, writeMark } = await import('#text/directives.ts');
const { safeCss, safeHtml } = await import('#core/shared/blocks/safe.ts');
const { fill, readTemplate, TemplateError } = await import('#core/shared/blocks/template.ts');
const { designBlock } = await import('#core/server/ask.ts');
const { Shelf } = await import('#core/server/blocks.ts');
const { configFrom } = await import('#core/server/config.ts');
const { openDatabase, start, Folder } = await import('#core/server/machine.ts');
const { Texts } = await import('#core/server/text.ts');
const { checkDirective } = await import('#core/shared/text/directives.ts');
const { markOf } = await import('#core/shared/text/grammar.ts');
type Config = import('#core/server/config.ts').Config;
type BlockFields = import('#core/shared/blocks/define.ts').BlockFields;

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
  expect(troubleIn({ ...eatery, template: '{{nme}}\n{{#each stars}}{{it}}{{/each}}' }).map(({ message }) => message)).toEqual(['No field {{nme}}', 'No field {{stars}}']);
  for (const block of blocks.all.values()) expect([block.name, troubleIn(block)]).toEqual([block.name, []]);
});

test('a mark reads into its fields, and is checked like any other', () => {
  const { html, css, plain } = drawnFrom('[!eatery name="Ah <Po>" score=4 note="Noon only\nCome early" map=https://maps.example.com/1]');
  expect(html).toBe('<div class="ink-block ink-eatery" data-block="eatery" data-fields="{&quot;name&quot;:&quot;Ah &lt;Po&gt;&quot;,&quot;score&quot;:&quot;4&quot;,&quot;note&quot;:&quot;Noon only\\nCome early&quot;,&quot;map&quot;:&quot;https://maps.example.com/1&quot;}"><div class="ink-in">'
    + '<h3 class="eatery-title">Ah &lt;Po&gt;</h3><span>★★★★</span><p>Noon only<br>Come early</p><a href="https://maps.example.com/1">maps.example.com</a></div></div>');
  expect(css).toEndWith('.ink-block.ink-eatery>.ink-in .eatery-title{color:teal}');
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

test('a conversation is drawn in bubbles, and any block of lines may be', () => {
  const { html, plain, css } = drawnFrom('```conversation\n@conversation tints=off\n@ada [Ada <b>] accent=#4e7a5e avatar=javascript:x\nada: **Hi**\n  <img src=x onerror=1>\nada: `code`\n+ 👍×2\n---\nme: [a](javascript:1) [b](https://a.b)\n```');
  expect(html).toContain('class="conversation-conv-thread" data-avatars="on" data-names="on" data-tints="off"');
  // Two in a row from one person are one run, with the name once.
  expect(html.match(/conv-name">Ada &lt;b&gt;</gu)).toHaveLength(1);
  expect(html).toContain('<strong>Hi</strong><br>&lt;img src=x onerror=1&gt;');
  expect(html).toContain('--conv-accent:#4e7a5e');
  expect(html).toContain('>A&lt;</div>');
  expect(html).toContain('<span class="conversation-conv-react-count">2</span>');
  expect(html).toContain('[a](javascript:1) <a href="https://a.b" rel="noopener">b</a>');
  expect(html.replace(/data-fields="[^"]*"/u, '')).not.toContain('javascript:x');
  expect(plain).toBe('<p><strong>Ada &lt;b&gt;</strong>: <strong>Hi</strong><br>&lt;img src=x onerror=1&gt;</p>\n<p><strong>Ada &lt;b&gt;</strong>: <code>code</code> 👍 2</p>\n<hr>\n<p><strong>me</strong>: [a](javascript:1) <a href="https://a.b">b</a></p>');
  expect(css).toContain('@container (max-width: 519px){.ink-block.ink-conversation>.ink-in .conversation-conv-thread{');
  const mine = { ...NEW_BLOCK, name: 'chat', form: 'lines' as const, line: '{who}: {text}', template: '<b>{{chat}}</b>' };
  expect(troubleIn(mine)).toEqual([]);
  expect(drawnFrom('```chat\na: \uE000chat\n```', blocksOf([mine], none)).html).toContain('<b><div class="chat-conv">');
  // Whoever has a field of that name gets what was filled in.
  expect(drawnFrom('```chat\n@chat chat=x\na: 1\n```', blocksOf([{ ...mine, fields: [{ key: 'chat', label: 'Chat', type: 'text' }] }], none)).html).toContain('<b>x</b>');
});

test('a line may stop early, and takes no longer the longer it is', () => {
  const days = { ...NEW_BLOCK, name: 'days', form: 'lines' as const, line: '{when} {where} — {note}' };
  const read = (source: string, block = days) => readLines(source, block).lines;
  expect(read('09:00 West Station — be early\n10:30 The lake\n  on foot')).toEqual([{ when: '09:00', where: 'West Station', note: 'be early' }, { when: '10:30', where: 'The lake\non foot', note: '' }]);
  expect(read('(a) [b]', { ...days, line: '({x}) [{y}]' })).toEqual([{ x: 'a', y: 'b' }]);
  const began = performance.now();
  read(`${'a '.repeat(20_000)}`, { ...days, line: '{a} {b} {c} {d} {e} {f}! {g}' });
  read(`${'a '.repeat(20_000)}`, { ...days, line: '{a} {b}! {c}' });
  expect(performance.now() - began).toBeLessThan(400);
  expect(troubleIn({ ...days, template: '<p></p>', example: '---\nnowhere' }).map(({ message }) => message)).toEqual(['“nowhere” does not match {when} {where} — {note}']);
});

test('a quote gives its title, its last line and all that is between', () => {
  const { html, plain } = drawnFrom('> [!poem] Quiet night [center]\n> Moon**light**\n> frost\n>\n> home\n> — Li Bai');
  expect(html).toContain('<blockquote class="poem-poem poem-poem--center"><p class="poem-poem__title">Quiet night</p><p>Moon<strong>light</strong><br/>frost</p><p>home</p><cite class="poem-poem__by">— Li Bai</cite></blockquote>');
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
/** One request as clients of today make it. */
const ask = async (method: string, params: Record<string, unknown> = {}) => (await (await fetch(`http://localhost:${port}/mcp`, {
  method: 'POST',
  headers: { authorization: `Bearer ${key}`, 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': method, ...(params.name || params.uri ? { 'Mcp-Name': String(params.name ?? params.uri) } : {}) },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } } }),
})).json() as { result: Record<string, any> }).result;
const tool = async (name: string, args: object = {}): Promise<Record<string, any>> => {
  const { isError, content: [{ text }] } = await ask('tools/call', { name, arguments: args }) as { content: [{ text: string }]; isError?: boolean };
  return isError ? { error: text } : JSON.parse(text.startsWith('{') ? text : JSON.stringify({ text }));
};
const read = async (path: string) => ((await (await fetch(`http://localhost:${port}/api/site/${path}`, { headers: { authorization: 'Bearer secret' } })).json()) as { post: { texts: Record<string, { html: string; markdown: string; blocks?: unknown }> } }).post.texts.en!;

test('a block goes away as a file and comes back the same', () => {
  const file = writeBlock(eatery);
  expect(file).toStartWith('---\nblock: eatery\nlabel: Restaurant\n');
  expect(file).toContain('\n  - { key: name, label: Name, type: text, required: true }\n');
  // What was left empty is not worth a line.
  expect(file).not.toContain('frame');
  expect(readBlock(file)).toEqual({ block: eatery, trouble: [] });
  for (const block of [...STARTS.map((one) => one.block), ...builtIn([])]) expect(takeBlock(writeBlock(block))).toEqual({ ...block, template: block.template.trim(), css: block.css.trim(), plain: block.plain.trim(), example: block.example.trim(), about: block.about.trim() });
  const odd = { ...eatery, label: 'yes: #1', icon: '🍜', words: ['a, b', '- c'], about: 'One.\n--- two: "three"', example: '[!eatery name="---"]\n---\n', plain: '<b>{{name}}</b>', fields: [{ key: 'on', label: 'On', type: 'switch', start: 'on' }, { key: 'name', label: '{x}', type: 'choice', options: ['1', 'no', 'a, b'] }] } as BlockFields;
  expect(takeBlock(writeBlock({ ...odd, template: '<b>{{name}}</b>' }))).toEqual({ ...odd, template: '<b>{{name}}</b>', example: '[!eatery name="---"]\n---' });
});

test('a block is found in an answer, and in what somebody typed by hand', () => {
  const said = 'Here it is:\n\n---\n\n````html\n---\nblock: book\nwords: [shu, livre]\nfields:\n  - key: title\n    label: Title\n    required: true\n  - { key: read, type: switch, start: true }\n  - { key: year, type: choice, options: [2025, 2026] }\nexample: |\n  [!book title="Sea"]\n---\n<b>{{title}}</b>\n<style>b { color: teal }</style>\n````\n\nPaste it under **Blocks**.';
  expect(takeBlock(said)).toEqual({
    ...NEW_BLOCK, name: 'book', label: 'book', words: ['shu', 'livre'], template: '<b>{{title}}</b>', css: 'b { color: teal }', example: '[!book title="Sea"]',
    fields: [{ key: 'title', label: 'Title', type: 'text', required: true }, { key: 'read', label: 'read', type: 'switch', start: 'on' }, { key: 'year', label: 'year', type: 'choice', options: ['2025', '2026'] }],
  });
  expect(readBlock('---\ntitle: A post\n---\n\nblock: no')).toBeNull();
  expect(readBlock('not at all')).toBeNull();
});

test('words on top need no quotes, and a blank of the line is no field', () => {
  const block = takeBlock("---\nblock: days\nlabel: Days: a plan # 1\nform: lines\nline: {when} {where}\nfields:\n  - { key: where, label: Where, type: text, required: true }\n  - { key: city, label: City, type: text }\nabout: One line each: a time, it's place\nexample: |\n  09:00 The lake\n---\n{{city}}{{#each lines}}<p>{{where}}</p>{{/each}}")!;
  expect(block).toMatchObject({ label: 'Days: a plan # 1', line: '{when} {where}', about: "One line each: a time, it's place", example: '09:00 The lake' });
  expect(block.fields.map(({ key: name }) => name)).toEqual(['city']);
  expect(takeBlock(writeBlock(block))).toEqual(block);
  expect(takeBlock(writeBlock(eatery).replace('block: eatery', 'block: diner'))!.example).toStartWith('[!diner ');
});

test('what is wrong in a file is said with its line', () => {
  const at = (text: string) => readBlock(text)?.trouble;
  expect(at('---\nblock: a\nabout: "open\n---\n<b>x</b>')).toMatchObject([{ line: 3 }]);
  expect(at('---\nblock: A b\ncolour: red\nfields:\n  - { key: x, type: image }\n---\n<b>x</b>')).toEqual([
    { line: 3, message: 'No field “colour”' }, { line: 2, message: 'Only lowercase letters, numbers and -' },
    { line: 4, message: 'x: “type” is one of text, long, number, choice, switch, picture, link, list' },
  ]);
  expect(at('---\nblock: a\n---\n\n<b>\n{{#if x}}</b>\n\n<style>\nb {}\n</style>\n\n<feed>\n<i>\n{{y}</i>\n</feed>\n')).toEqual([{ line: 6, message: '{{#if}} is not closed' }, { line: 14, message: '{{ is not closed' }]);
  expect(at('---\nblock: a\n---\n')).toEqual([{ message: 'Needs HTML or a frame' }]);
});

test('any site gets a block finished, and one that draws it gets it as it was written', async () => {
  app.store.db.query('INSERT INTO songs (key, song, at) VALUES (?, ?, ?)').run('tape:7', JSON.stringify({ id: '7', title: 'Rain & sun', artist: 'Nobody', artwork: 'https://a.b/7.jpg', url: 'https://a.b/7' }), Date.now());
  const made = await tool('save_block', { file: writeBlock({ ...eatery, icon: '🍜' }) });
  expect(made.error).toBeUndefined();
  expect(made.drawn).toContain('★★★★');
  const begun = await tool('create_post', { title: 'Out to eat', slug: 'out', markdown: [
    'Before', '[!eatery name="Ah Po" score=4]', '[!theirs id=1]', '[!music tape=7]', '> [!poem] Two\n> a\n>\n> [!eatery name=Inner]', '```conversation\nme: hi\n```', '[!eatery name=Last]', ':::callout 💡\nA note\n:::',
  ].join('\n\n') });
  const post = begun.id ?? begun.post;
  expect(await tool('publish_post', { post })).toMatchObject({ published: true });

  const whole = await read('posts/out');
  expect(whole.blocks).toBeUndefined();
  expect(whole.html).toStartWith('<style>.ink-block.ink-eatery{');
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

// The styles are there once for all of a kind, and those drawn before a block had a box of its own have none that fit.
test('where one kind is drawn anew, so are all that share its styles', () => {
  const inner = { ...NEW_BLOCK, name: 'inner', template: '<i>new</i>' };
  const outer = { ...NEW_BLOCK, name: 'outer', form: 'quote' as const, template: '<div class="w">{{content}}</div>', css: '.w{color:red}' };
  const shelf = new Shelf({ list: () => [inner, outer].map((block) => ({ id: block.name, ...block })), onActions: () => undefined, get: () => null } as never, new Texts([]), { directives: {}, code: {}, songSources: [] } as never, { known: () => null } as never, { card: () => null } as never);
  const old = (data: object, name: string, html: string) => ({ name, data, html: `<div class="ink-block ink-${name}">${html}</div>` });
  const pieces = [
    { name: 'outer', data: undefined, html: '<style>.old{}</style>' },
    old({ name: 'outer', given: {}, content: [{ data: { name: 'inner', given: {} }, html: '<i>old</i>', plain: '' }] }, 'outer', '<i>old</i>'),
    old({ name: 'outer', given: {}, content: ['<p>alone</p>'] }, 'outer', '<p>alone</p>'),
  ];
  let html = '';
  const blocks = pieces.map(({ name, data, html: piece }) => { html += piece; return { name, source: '', plain: '', ...(data && { data }), at: [html.length - piece.length, html.length] }; });
  const drawn = shelf.redone({ html, blocks } as never, 'inner').html;
  expect(drawn).toContain('<i>new</i>');
  expect(drawn.match(/<div class="ink-in"><div class="outer-w">/gu)).toHaveLength(2);
});

test('what is out keeps its look until it is given the new one', async () => {
  told.length = 0;
  const changed = await tool('save_block', { file: writeBlock({ ...eatery, template: '<h2>{{name}}</h2>', css: 'h2 { color: olive }' }) });
  expect(changed.posts_with_the_old_look).toBe(1);
  expect((await read('posts/out')).html).toContain('<h3 class="eatery-title">Ah Po</h3>');
  expect(await tool('redraw_blocks', { block: 'poem' })).toEqual({ redrawn: 0 });
  expect(await tool('redraw_blocks')).toEqual({ redrawn: 1 });
  const { html } = await read('posts/out');
  expect(html).toContain('<h2>Ah Po</h2></div></div>');
  // Also where it stands in another one.
  expect(html).toContain('<h2>Inner</h2></div></div>');
  expect((await read('posts/out?plain')).html).toContain('<h2>Inner</h2>');
  expect(html).toContain('.ink-block.ink-eatery>.ink-in h2{color:olive}');
  expect(html).not.toContain('teal');
  expect(html).toContain('<p>Before</p><div');
  expect((await read('posts/out?draws=*')).html).toContain('<p>[!eatery name="Ah Po" score=4]</p>');
  expect(await tool('redraw_blocks')).toEqual({ redrawn: 0 });
  await Bun.sleep(30);
  expect(told.map(({ event }) => event)).toEqual(['blocks']);
  // One that is gone leaves what readers have alone.
  expect(await tool('delete', { block: 'eatery' })).toEqual({ deleted: true });
  expect(await tool('redraw_blocks')).toEqual({ redrawn: 0 });
  expect((await read('posts/out')).html).toContain('<h2>Ah Po</h2></div></div>');
});

test('a definition that will not work is not taken', async () => {
  const thing = { ...NEW_BLOCK, name: 'thing', label: 'thing', template: '<p>x</p>' };
  const save = (set: Partial<BlockFields>, more = {}) => tool('save_block', { file: writeBlock({ ...thing, ...set }), ...more });
  const wrong = async (set: Partial<BlockFields>) => (await save(set)).error;
  expect(await wrong({ name: 'No Good' })).toBe('Line 2: Only lowercase letters, numbers and -.');
  expect(await wrong({ template: '<b>\n{{#if a}}' })).toBe('Line 8: {{#if}} is not closed.');
  expect(await wrong({ template: '' })).toContain('HTML or a frame');
  expect(await wrong({ frame: 'http://a.b' })).toContain('https://');
  expect(await wrong({ fields: [{ key: 'a', label: 'A', type: 'text' }, { key: 'a', label: 'B', type: 'text' }] })).toContain('a: The name is taken');
  expect((await tool('save_block', { file: '<p>x</p>' })).error).toContain('no block in this');
  expect(await save({})).toMatchObject({ block: 'thing', page: `http://localhost:${port}/settings/blocks/thing` });
  expect(await save({ name: 'things' }, { was: 'thing' })).toMatchObject({ block: 'things' });
  expect((await save({ name: 'poem' }, { was: 'things' })).error).toContain('Another one goes by the name');
  await save({}, { was: 'things' });
  // A built-in one can be made over, and comes back when that is deleted.
  const poem = await tool('list_blocks', { block: 'poem' });
  expect(poem.made).toBe('built in');
  await tool('save_block', { file: String(poem.file).replace(/<style>[\s\S]*<\/style>/u, '<style>.title { color: red }</style>') });
  expect(await tool('list_blocks', { block: 'poem' })).toMatchObject({ made: 'here', file: expect.stringContaining('.title { color: red }') });
  await tool('delete', { block: 'poem' });
  expect((await tool('list_blocks', { block: 'poem' })).made).toBe('built in');
  expect(app.store.list('block').map(({ name }) => name)).toEqual(['thing']);
  void Y;
});

test('an agent is told how to make one: by a tool, a prompt and a skill', async () => {
  const guide = String((await tool('how_to_make_a_block')).text);
  // The example in it is one.
  expect(takeBlock(guide)).toMatchObject({ name: 'eatery', form: 'mark' });
  expect(guide).toContain(`http://localhost:${port}/settings/blocks/<name>`);

  const { prompts } = await ask('prompts/list');
  expect(prompts.map(({ name }: { name: string }) => name)).toEqual(['make_block']);
  const { messages } = await ask('prompts/get', { name: 'make_block', arguments: { wish: 'A film I saw' } });
  expect(messages[0].content.text).toStartWith('A film I saw\n\n');
  expect(messages[0].content.text).toContain(guide);

  const { skills: [skill] } = await ask('skills/list');
  expect((await ask('skills/get', { uri: skill.uri })).skill).toEqual(skill);
  const { contents: [{ text }] } = await ask('resources/read', { uri: skill.uri });
  expect(text).toStartWith(`---\nname: ${skill.frontmatter.name}\ndescription: ${skill.frontmatter.description}\n---\n`);
  expect(skill.uri).toBe(`skill://${skill.frontmatter.name}/SKILL.md`);
  expect(skill.resources).toEqual([{ uri: skill.uri, digest: `sha256:${new Bun.CryptoHasher('sha256').update(text).digest('hex')}`, size: new TextEncoder().encode(text).length }]);
});

test('a model behind it designs one, and gets to mend what is wrong once', async () => {
  const heard: { role: string; content: string }[][] = [];
  const good = writeBlock({ ...eatery, name: 'film', label: 'Film', example: '[!film name=Sea]' });
  let says = [good.replace('{{/if}}', ''), `Here:\n\`\`\`html\n${good}\`\`\``];
  const model = Bun.serve({ port: 0, fetch: async (request) => { heard.push(((await request.json()) as { messages: { role: string; content: string }[] }).messages); return Response.json({ choices: [{ message: { content: says[heard.length - 1] } }] }); } });
  const config = { origin: 'https://ink.example', ask: { address: `http://localhost:${model.port}/`, model: 'm', key: '' } } as unknown as Config;
  expect(await designBlock({ wish: 'A film' }, config)).toBe(good);
  expect(heard[0]![0]!.content).toStartWith('A film\n\n');
  expect(heard[1]!.map(({ role }) => role)).toEqual(['user', 'assistant', 'user']);
  expect(heard[1]![2]!.content).toContain('is not closed');
  heard.length = 0;
  says = ['No.', 'Still no.'];
  expect(await designBlock({ wish: 'Rounder', file: good }, config)).toBeNull();
  expect(heard[0]![0]!.content).toContain(good.trim());
  expect(await designBlock({ wish: 'x' }, { ...config, ask: null } as unknown as Config)).toBeNull();
  void model.stop(true);
});
