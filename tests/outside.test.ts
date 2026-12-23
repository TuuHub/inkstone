// What other places give you to leave with, read into the blocks of this one.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { getSchema } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { MarkdownManager } from '@tiptap/markdown';
import { Window } from 'happy-dom';

import { grammarFor } from '../src/shared/text/grammar.ts';
import { settle, teachMarkdown } from '../src/shared/text/markdown.ts';
import { bareNodes } from '../src/shared/text/nodes.ts';

const window = new Window();
const globals = ['DOMParser', 'Node', 'NodeFilter', 'Element', 'document'] as const;
const before = new Map(globals.map((name) => [name, (globalThis as Record<string, unknown>)[name]]));
// A parser per page, as in a browser: happy-dom ties one to its window.
beforeAll(() => { for (const name of globals) (globalThis as Record<string, unknown>)[name] = window[name as keyof Window]; });
afterAll(() => { for (const [name, value] of before) (globalThis as Record<string, unknown>)[name] = value; });

const { pairedNotes, readHtml, settleMarkdown, withoutMarkup } = await import('../src/client/outside/text.ts');
const { readWordPressText } = await import('../src/client/outside/wordpress.ts');
const { readFront, readMarkdown } = await import('../src/client/outside/pages.ts');
const { readShelf } = await import('../src/client/outside/look.ts');
const { catchStray } = await import('../src/client/outside/folder.ts');
const { layOut } = await import('../src/client/outside/tree.ts');

const schema = getSchema(bareNodes([]));
const grammar = grammarFor({ clip: { kind: 'block', attributes: { id: { required: true } }, from: '^https://example\\.com/clip\\?id=(?<id>\\d+)' } });
const read = (html: string) => readHtml(html, schema, grammar).node;
/** The blocks in a line each: what they are, what they show, what they say. */
const outline = (node: ProseMirrorNode) => {
  const lines: string[] = [];
  node.forEach((block) => {
    const { attrs } = block;
    const shows = (attrs.pictures as { src: string }[] | undefined)?.map(({ src }) => src.split('/').at(-1)).join('+') ?? attrs.src ?? attrs.url ?? attrs.href ?? '';
    lines.push([block.type.name, shows, attrs.width && attrs.width !== 'regular' ? `(${attrs.width})` : '', block.textContent].filter(Boolean).join(' '));
  });
  return lines;
};

test('a file let go beside the place for it does not take the place of the app', () => {
  const page = new EventTarget();
  catchStray(page);
  const drags = (kind: string, types: string[], taken = false) => {
    const event = Object.assign(new Event(kind, { cancelable: true }), { dataTransfer: { types, dropEffect: 'copy' } });
    if (taken) event.preventDefault();
    page.dispatchEvent(event);
    return [event.defaultPrevented, event.dataTransfer.dropEffect];
  };
  expect(drags('dragover', ['Files'])).toEqual([true, 'none']);
  expect(drags('drop', ['Files'])).toEqual([true, 'none']);
  // Where there is a place for it, and words on their way into a field.
  expect(drags('dragover', ['Files'], true)).toEqual([true, 'copy']);
  expect(drags('dragover', ['text/plain'])).toEqual([false, 'copy']);
});

test('Ghost: every card it has becomes a block', () => {
  expect(outline(read(`
    <figure class="kg-card kg-gallery-card kg-width-wide kg-card-hascaption"><div class="kg-gallery-container"><div class="kg-gallery-row"><div class="kg-gallery-image"><img src="https://a.b/1.jpg" width="10" height="20"></div><div class="kg-gallery-image"><img src="https://a.b/2.jpg"></div></div></div><figcaption><p><span style="white-space: pre-wrap;">Two of them</span></p></figcaption></figure>
    <figure class="kg-card kg-video-card kg-width-regular" data-kg-thumbnail="https://a.b/t.jpg"><div class="kg-video-container"><video src="https://a.b/f.mp4" poster="https://img.spacergif.org/v1/1x1/0a/spacer.png" width="16" height="9"></video></div><figcaption>The sea</figcaption></figure>
    <figure class="kg-card kg-image-card"><a href="https://c.d/"><img src="https://a.b/3.jpg"></a></figure>
    <div class="kg-card kg-callout-card kg-callout-card-blue"><div class="kg-callout-emoji">💡</div><div class="kg-callout-text">Mind <b>this</b></div></div>
    <figure class="kg-card kg-embed-card"><iframe width="200" height="150" src="https://www.youtube.com/embed/abcdefghijk?feature=oembed"></iframe></figure>
    <iframe src="https://example.com/clip?id=42"></iframe>
  `))).toEqual([
    'gallery 1.jpg+2.jpg (wide) Two of them', 'video https://a.b/f.mp4 The sea', 'figure https://a.b/3.jpg', 'callout Mind this',
    'embed https://www.youtube.com/embed/abcdefghijk?feature=oembed', 'paragraph [!clip id=42]',
  ]);
});

test('code is its lines and its language, however a page shows it', () => {
  const codes = (html: string) => {
    const said: string[] = [];
    read(html).forEach(({ type, attrs, textContent }) => said.push(`${type.name} ${attrs.language ?? '-'} ${JSON.stringify(textContent)}`));
    return said;
  };
  // Docusaurus and others with a box for each line, an empty one among them.
  expect(codes('<div class="language-js codeBlockContainer"><pre class="prism-code"><code><div class="token-line"><span>let</span> a;</div><div class="token-line">\n</div><div class="token-line">  b();</div></code><button>Copy</button></pre></div>')).toEqual(['codeBlock js "let a;\\n\\n  b();"']);
  expect(codes('<pre><code class="language-ts"><span class="token-line" style="display:block">a<br></span><span class="token-line" style="display:block">b<br></span></code></pre>')).toEqual(['codeBlock ts "a\\nb"']);
  expect(codes('<pre><code><div>a</div><div></div><div>b</div>\nc</code></pre>')).toEqual(['codeBlock - "a\\n\\nb\\nc"']);
  // Hexo, and Jekyll with its numbers.
  expect(codes('<figure class="highlight python"><table><tr><td class="gutter"><pre><span class="line">1</span><br><span class="line">2</span><br></pre></td><td class="code"><pre><span class="line">a = 1</span><br><span class="line">b</span><br></pre></td></tr></table></figure>')).toEqual(['codeBlock python "a = 1\\nb"']);
  expect(codes('<figure class="highlight json"><table><tr><td class="code"><pre>{}</pre></td></tr></table></figure>')).toEqual(['codeBlock json "{}"']);
  expect(codes('<div class="language-ruby highlighter-rouge"><div class="highlight"><pre class="highlight"><code><table class="rouge-table"><tbody><tr><td class="gutter gl"><pre class="lineno">1\n2\n</pre></td><td class="code"><pre>puts 1\nputs 2\n</pre></td></tr></tbody></table></code></pre></div></div>')).toEqual(['codeBlock ruby "puts 1\\nputs 2"']);
  expect(codes('<div class="highlight highlight-source-shell"><pre><span class="lineno">1 </span>ls</pre></div>')).toEqual(['codeBlock shell "ls"']);
  // As it always was, and a table of numbers that is one.
  expect(codes('<pre><code class="language-js">a\n  b</code></pre><pre>c<br>d</pre>')).toEqual(['codeBlock js "a\\n  b"', 'codeBlock - "c\\nd"']);
  expect(codes('<div class="lang-zh"><pre>e</pre></div>')).toEqual(['codeBlock - "e"']);
  expect(codes('<table><tr><td>1</td><td>two</td></tr></table>')).toEqual(['table - "1two"']);
});

test('WordPress: blocks, and the shortcodes of older posts', () => {
  expect(outline(read('<p>a <a href="https://c.d/"><img src="https://a.b/1.jpg"></a><br><em>under</em><br>b</p><p><img src="https://a.b/2.jpg"></p>'))).toEqual(['paragraph a', 'figure https://a.b/1.jpg under', 'paragraph b', 'figure https://a.b/2.jpg']);
  expect(outline(read(readWordPressText(`<!-- wp:gallery {"ids":[1,2]} -->
<figure class="wp-block-gallery has-nested-images columns-2"><figure class="wp-block-image"><img src="https://a.b/1.jpg" alt=""/></figure><figure class="wp-block-image"><img src="https://a.b/2.jpg" alt=""/></figure><figcaption class="blocks-gallery-caption wp-element-caption">Both</figcaption></figure>
<!-- /wp:gallery -->
<!-- wp:embed {"url":"https://youtu.be/abcdefghijk"} -->
<figure class="wp-block-embed"><div class="wp-block-embed__wrapper">
https://youtu.be/abcdefghijk
</div><figcaption>A film</figcaption></figure>
<!-- /wp:embed -->
<!-- wp:table --><figure class="wp-block-table"><table><tbody><tr><td>a</td><td>b</td></tr></tbody></table></figure><!-- /wp:table -->
<!-- wp:details --><details class="wp-block-details"><summary>More</summary><!-- wp:paragraph --><p>inside</p><!-- /wp:paragraph --></details><!-- /wp:details -->
<ul><li><label><input type="checkbox" checked> done</label></li><li>open</li></ul>
<!-- wp:buttons --><div class="wp-block-buttons"><div class="wp-block-button"><a class="wp-block-button__link" href="https://c.d/">Go</a></div></div><!-- /wp:buttons -->`)))).toEqual([
    'gallery 1.jpg+2.jpg (wide) Both', 'embed https://www.youtube-nocookie.com/embed/abcdefghijk A film', 'table ab', 'toggle inside', 'taskList doneopen', 'button https://c.d/ Go',
  ]);

  const attached = new Map([['7', { src: 'https://a.b/7.jpg', alt: 'seven', caption: '', w: 4, h: 3 }], ['8', { src: 'https://a.b/8.jpg', alt: '', caption: '', w: null, h: null }]]);
  expect(outline(read(readWordPressText(`First line
second line

[caption id="x" align="alignnone" width="300"]<a href="https://a.b/9.jpg"><img src="https://a.b/9-300x200.jpg" width="300" height="200" /></a> Under it[/caption]

[gallery ids="7,8"]

[video src="https://a.b/f.mp4"][/video]

https://vimeo.com/123456`, { attached })))).toEqual([
    'paragraph First linesecond line', 'figure https://a.b/9.jpg Under it', 'gallery 7.jpg+8.jpg (wide)', 'video https://a.b/f.mp4', 'embed https://player.vimeo.com/video/123456',
  ]);
});

test('WordPress: what was written by hand, with and without empty lines', () => {
  expect(outline(read(readWordPressText(`Before
<h2>A title</h2>
right under it
in two lines
<p style="text-align:center"><img src="https://a.b/1.jpg"></p>
After the picture.

&nbsp;

<ul>
	<li>one
<ul>
	<li>in one</li>
	<li>and two</li>
</ul>
</li>
	<li>two</li>
</ul>
<div class="box"><div>deep

down</div>
and up</div>
<hr />
[audio http://a.b/old.mp3]

[audio]

<p>never closed`, { id: '3', attached: new Map([['9', { under: '3', src: 'https://a.b/9.mp3', alt: '', caption: '', w: null, h: null }]]) })))).toEqual([
    'paragraph Before', 'heading A title', 'paragraph right under itin two lines', 'figure https://a.b/1.jpg', 'paragraph After the picture.', 'bulletList onein oneand twotwo',
    'paragraph deep', 'paragraph down', 'paragraph and up', 'horizontalRule', 'audio http://a.b/old.mp3', 'audio https://a.b/9.mp3', 'paragraph never closed',
  ]);
});

test('a file of Markdown says what it is on top', () => {
  expect(readFront('---\ntitle: "A: b"\ntags: [one, two]\ndraft: true\ncategories:\n  - three\n---\nText').about).toEqual({ title: 'A: b', tags: ['one', 'two'], draft: true, categories: ['three'] });
  const post = readMarkdown('posts/2024-05-01-by-the-sea.md', '# By the sea\n\nIt was ![[shore.png|300]] late.');
  expect(post).toMatchObject({ title: 'By the sea', slug: 'by-the-sea', publishedAt: '2024-05-01T00:00:00.000Z', folder: 'posts', markdown: 'It was ![](<shore.png>) late.' });
});

test('what is said of the writer is not said of the post, and words can go over lines', () => {
  const { about } = readFront('---\ntitle: Boxes\ndescription: >-\n  Words over\n  two lines\nauthors:\n  - name: Joel\n    title: Boss\n    url: https://a.b\n  - Ada\ntags: [\n  one,\n  two\n]\ncategories:\n- [web, dev]\ncover:\n  image: /c.png\n  title: inner\n---\nText');
  expect(about).toMatchObject({ title: 'Boxes', description: 'Words over two lines', authors: ['Joel', 'Ada'], tags: ['one', 'two'], categories: ['web', 'dev'], image: '/c.png' });
  expect(readFront('+++\ntitle = "A"\n[params]\ntitle = "B"\nx = 1\n+++\n').about).toMatchObject({ title: 'A', x: '1' });
  const id = 'a'.repeat(32);
  expect(readMarkdown(`Rain ${id}.md`, '# Rain\n\nTags: sea, wind\nCreated: December 1, 2026 10:00 AM\n\nText')).toMatchObject({ title: 'Rain', tags: [{ name: 'sea' }, { name: 'wind' }], markdown: 'Text' });
  expect(readMarkdown(`Rain ${id}.md`, '# Rain\n\nNote: it rains\n\nText').markdown).toBe('Note: it rains\n\nText');
});

test('what generators read beside Markdown becomes what it shows', () => {
  const of = (text: string, path = 'a.md') => readMarkdown(path, `---\ntitle: x\n---\n${text}`).markdown;
  for (const [before, after] of [
    // Hugo
    ['a\n\n<!--more-->\n\nb', 'a\n\nb'],
    ['{{< figure src="/a.jpg" title="T" caption="Under *it*" alt="Alt" >}}', '![Alt](</a.jpg>)\n*Under it*'],
    ['{{< youtube id="abc" autoplay="true" >}}', 'https://www.youtube.com/watch?v=abc'],
    ['{{< highlight go "linenos=table" >}}\nx := `a`\n{{< /highlight >}}', '```go\nx := `a`\n```'],
    ['{{% notice tip "Look" %}}\nHere\n{{% /notice %}}', '> [!tip]\n> Here'],
    ['{{< callout type="warning" >}}\nMind **this**.\n{{< /callout >}}', '> [!warning]\n> Mind **this**.'],
    ['{{< tweet user="ada" id="12" >}}', 'https://twitter.com/ada/status/12'],
    // Jekyll
    ['{% highlight ruby linenos %}\nputs 1\n{% endhighlight %}', '```ruby\nputs 1\n```'],
    ['![a]({{ site.baseurl }}/a.png) ![b]({% link b.png %}){: width="3" }', '![a](/a.png) ![b](</b.png>)'],
    ['{% include figure.html src="x.png" caption="y" %}', '![](<x.png>)\n*y*'],
    ['## Title {#my-id}\n\n[TOC]\n\nb', '## Title\n\n\n\nb'],
    // Hexo
    ['{% asset_img left a.jpg 300 200 "说 明" %}', '![说 明](<a.jpg>)'],
    ['{% codeblock 标题 lang:js %}\nlet a\n{% endcodeblock %}', '```js title="标题"\nlet a\n```'],
    ['一\n{% note info %}\n提示\n{% endnote %}\n二', '一\n\n> [!info]\n> 提示\n\n二'],
    ['{% blockquote 某人 %}\n引用\n{% endblockquote %}', '> 引用\n>\n> — 某人'],
    // Docusaurus, VuePress, MkDocs
    [':::tip[My tip]\nUse\n\n```js\n:::\n```\n:::', '> [!tip] My tip\n> Use\n>\n> ```js\n> :::\n> ```'],
    ['::: details More\nIn\n:::', ':::toggle More\nIn\n:::'],
    ['!!! warning "Watch"\n    One\n\n    Two\n\nAfter', '> [!warning] Watch\n> One\n>\n> Two\n\nAfter'],
    // Obsidian and Notion
    ['Seen %%not seen%% 100%% ^abc12', 'Seen  100%%'],
    ['<aside>\n💡 Mind\n\n</aside>', ':::callout 💡\nMind\n:::'],
    // Left as they are
    ['`{{< youtube abc >}}` {{< unknown a >}} {% unknown %} {{ page.title }}', '`{{< youtube abc >}}` {{< unknown a >}} {% unknown %} {{ page.title }}'],
    [':::callout 💡 {color="blue"}\nOwn\n:::', ':::callout 💡 {color="blue"}\nOwn\n:::'],
    ['x ^2\n\n\n\ny', 'x ^2\n\n\n\ny'],
  ] as const) expect(of(before)).toBe(after);
  expect(of("import Tabs from '@theme/Tabs';\nexport const A = () => (\n  <b/>\n);\n\nText {/* note */}", 'a.mdx')).toBe('Text');
});

test('folders become notes that lie under one another', () => {
  const lay = (...paths: string[]) => {
    const name = (laid: ReturnType<typeof layOut>[number]): string => `${laid.under ? `${name(laid.under)} > ` : ''}${laid.title}${laid.post ? '' : ' (folder)'}`;
    return layOut(paths.map((path) => readMarkdown(path, 'x'))).map(name);
  };
  // As Obsidian keeps them, in the folder they were packed in.
  expect(lay('Vault/Servers/backup.md', 'Vault/Servers.md', 'Vault/Kitchen/stew.md', 'Vault/Kitchen/Kitchen.md', 'Vault/Trips/2024/Rome.md', 'Vault/Trips/2024/index.md')).toEqual([
    'Kitchen', 'Kitchen > stew', 'Servers', 'Servers > backup', 'Trips (folder)', 'Trips (folder) > 2024', 'Trips (folder) > 2024 > Rome',
  ]);
  // As Notion does, with an id behind every name.
  const id = 'f'.repeat(32);
  expect(lay(`Export/Home ${id}.md`, `Export/Home ${id}/Plans ${id}.md`)).toEqual(['Home', 'Home > Plans']);
  expect(lay('a/x/x/x.md', 'a/x/x.md', 'a/x.md', 'a/b.md')).toEqual(['b', 'x', 'x > x', 'x > x > x']);
  expect(lay('one.md', 'two.md', 'Vault/README.md')).toEqual(['one', 'two', 'Vault']);
  expect(layOut([readMarkdown('a.md', 'x'), { ...readMarkdown('b.md', 'y'), folder: undefined, file: undefined }]).length).toBe(2);
});

test('a file made here says everything it needs to come back', () => {
  const post = readMarkdown('posts/by-the-sea.en.md', '---\ntitle: "By the sea"\nslug: "by-the-sea"\ntranslates: "by-the-sea"\nlang: "en"\nauthors: ["Ada","Lin"]\nstatus: "archived"\nseo_title: "Sea"\nimage: "https://a.b/1.jpg"\nimage_by: "Ada"\nimage_by_url: "https://a.b/ada"\n---\n\nLate.');
  expect(post).toMatchObject({ translates: { lang: 'en', slug: 'by-the-sea' }, authors: ['Ada', 'Lin'], archived: true, seoTitle: 'Sea', cover: { by: { name: 'Ada', url: 'https://a.b/ada' } } });
  expect(readMarkdown('a.md', '---\nid: "post-one-1"\n---\nx')).toMatchObject({ id: 'post-one-1', translates: null });
  expect(readMarkdown('a.md', '---\nid: 7\n---\nx').id).toBeUndefined();
  expect(readMarkdown('a.md', '---\nstatus: "draft"\nstage: "revising"\ndeferred: "2026-05-01"\n---\nx')).toMatchObject({ stage: 'revising', deferred: '2026-05-01' });
  // Others mean something of their own by these words.
  expect(readMarkdown('a.md', '---\nstage: "beta"\ndeferred: "yes"\n---\nx')).not.toHaveProperty('stage');
});

test('blocks come along with an export', async () => {
  const file = (name: string, text: string) => new File([text], name);
  const card = '---\nblock: card\nfields:\n  - { key: title }\n---\n<p>{{title}}</p>\n';
  const shelf = await readShelf([file('sea.md', '# By the sea'), file('blocks/card.html', card), file('page.html', '<title>Hello</title><p>x</p>'), file('inkstone.json', '{ "entries": [], "blocks": [] }')]);
  expect(shelf).toMatchObject({ from: 'Markdown and HTML', posts: [{ title: 'By the sea' }, { title: 'Hello' }], blocks: [{ name: 'card', label: 'card', form: 'mark' }] });
  expect((await readShelf([file('card.html', card)])).blocks).toHaveLength(1);
  await expect(readShelf([file('inkstone.json', '{}')])).rejects.toThrow();
});

test('markup and bare addresses in Markdown become what they show', () => {
  const manager = new MarkdownManager({ extensions: bareNodes([]), markedOptions: { gfm: true, breaks: true } });
  teachMarkdown(manager.instance);
  const from = (markdown: string) => outline(schema.nodeFromJSON({ type: 'doc', content: settleMarkdown(settle(manager.parse(markdown).content ?? [], []), schema, grammar) }));
  expect(from('<p align="center">\n  <img src="https://a.b/1.png" width="300">\n</p>\n\nhttps://youtu.be/abcdefghijk\n\nhttps://example.com/clip?id=42\n\nhttps://example.com/\n\n<video src="https://a.b/f.mp4" controls></video>\n\n<div>\n\ninside\n\n</div>')).toEqual([
    'figure https://a.b/1.png', 'embed https://www.youtube-nocookie.com/embed/abcdefghijk', 'paragraph [!clip id=42]', 'paragraph https://example.com/', 'video https://a.b/f.mp4', 'paragraph inside',
  ]);
});

test('markup kept from before turns into blocks, and only what cannot stays', () => {
  const doc = schema.nodeFromJSON({ type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Before' }] },
    { type: 'htmlBlock', attrs: { html: '<figure class="kg-card kg-gallery-card"><img src="https://a.b/1.jpg"><img src="https://a.b/2.jpg"></figure>' } },
    { type: 'htmlBlock', attrs: { html: '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>' } },
  ] });
  const turned = withoutMarkup(doc, schema, grammar)!;
  expect(outline(turned)).toEqual(['paragraph Before', 'gallery 1.jpg+2.jpg', 'htmlBlock']);
  expect(withoutMarkup(turned, schema, grammar)).toBeNull();
});

test('notes: the number and the way back make one, whoever made the page', () => {
  // Pandoc, kramdown with a note used twice, GitHub, Word, and what inkstone gives out itself.
  expect(outline(read('<p>x<a href="#fn1" class="footnote-ref" id="fnref1"><sup>1</sup></a>.</p><section class="footnotes"><hr><ol><li id="fn1"><p>One <a href="#fnref1" class="footnote-back">↩</a></p></li></ol></section>'))).toEqual(['paragraph x[^1].', 'paragraph [^1]: One']);
  expect(outline(read('<p>x<sup id="fnref:a"><a href="#fn:a">1</a></sup> y<sup id="fnref:a:1"><a href="#fn:a">1</a></sup></p><div class="footnotes"><ol><li id="fn:a"><p>One&nbsp;<a href="#fnref:a">↩</a>&nbsp;<a href="#fnref:a:1">↩<sup>2</sup></a></p></li></ol></div><p>End</p>'))).toEqual(['paragraph x[^a] y[^a]', 'paragraph [^a]: One', 'paragraph End']);
  expect(outline(read('<p>x<sup><a href="#user-content-fn-1" id="user-content-fnref-1">1</a></sup> y<sup><a href="#user-content-fn-2" id="user-content-fnref-2">2</a></sup></p><section data-footnotes class="footnotes"><h2 class="sr-only">Footnotes</h2><ol><li id="user-content-fn-1"><p>One <a href="#user-content-fnref-1">↩</a></p></li><li id="user-content-fn-2"><p>Two <a href="#user-content-fnref-2">↩</a></p></li></ol></section>'))).toEqual(['paragraph x[^1] y[^2]', 'paragraph [^1]: One', 'paragraph [^2]: Two']);
  expect(outline(read('<p>x<a href="#_ftn1" name="_ftnref1">[1]</a></p><div id="ftn1"><p><a href="#_ftnref1" name="_ftn1">[1]</a> One</p></div>'))).toEqual(['paragraph x[^1]', 'paragraph [^1]: One']);
  expect(outline(read('<p>x<sup><a href="#fn1" id="ref1">1</a></sup></p><ol class="notes"><li id="fn1">One <a href="#ref1">↑</a></li></ol>'))).toEqual(['paragraph x[^1]', 'paragraph [^1]: One']);
  // Where a text has notes already, the new ones go by names that are free.
  const page = new DOMParser().parseFromString('<p>x<a href="#fn1" id="r1">1</a> y<a href="#fn2" id="r2">2</a></p><ol><li id="fn1">One <a href="#r1">↩</a></li><li id="fn2">Two <a href="#r2">↩</a></li></ol>', 'text/html');
  pairedNotes(page.body, page, ['1', 'a']);
  expect(page.body.textContent).toBe('x[^2] y[^3][^2]: One[^3]: Two');
  // A list of contents, and a heading that leads back to it, are links.
  expect(outline(read('<ul><li><a href="#a" id="to-a">Part A</a></li></ul><h2 id="a">Part A <a href="#to-a">up</a></h2><p>Words</p>'))).toEqual(['bulletList Part A', 'heading Part A up', 'paragraph Words']);
});

test('what is said under code and tables stays with them', () => {
  const code = read('<figure class="kg-card kg-code-card"><pre><code class="language-js">let a</code></pre><figcaption>src/a.js</figcaption></figure>').child(0);
  expect([code.attrs.language, code.textContent]).toEqual(['js title="src/a.js"', 'let a']);
  for (const html of [
    '<table><caption>Rain by month</caption><tbody><tr><td>1</td></tr></tbody></table>',
    '<figure class="wp-block-table"><table><tbody><tr><td>1</td></tr></tbody></table><figcaption>Rain by month</figcaption></figure>',
  ]) {
    const [table, ...rest] = read(html).children;
    expect([table!.attrs.caption, table!.childCount, table!.textContent, rest.length]).toEqual(['Rain by month', 1, '1', 0]);
  }
  // A link has no place in a table's title: the line stays a line.
  expect(outline(read('<figure><table><tbody><tr><td>1</td></tr></tbody></table><figcaption>From <a href="https://a.b/">here</a></figcaption></figure>'))).toEqual(['table 1', 'paragraph From here']);
});

test('in a gallery every picture keeps its own caption', () => {
  const box = read('<figure class="wp-block-gallery"><figure class="wp-block-image"><img src="https://a.b/1.jpg" alt="Sea"><figcaption>Before</figcaption></figure><figure class="wp-block-image"><img src="https://a.b/2.jpg"></figure><figcaption>Both</figcaption></figure>').child(0);
  expect([(box.attrs.pictures as { alt: string; said?: string }[]).map(({ alt, said }) => [alt, said]), box.textContent]).toEqual([[['Sea', 'Before'], ['', undefined]], 'Both']);
  // Out and in again, as inkstone writes it.
  const own = read('<figure class="kg-card kg-gallery-card"><div class="kg-gallery-container"><div class="kg-gallery-row"><div class="kg-gallery-image"><img src="https://a.b/1.jpg"><p class="kg-gallery-caption">Before</p></div><div class="kg-gallery-image"><img src="https://a.b/2.jpg"></div></div></div></figure>').child(0);
  expect((own.attrs.pictures as { said?: string }[]).map(({ said }) => said)).toEqual(['Before', undefined]);
});

test('of the folder of a site only what somebody wrote is brought in', async () => {
  const at = (path: string, text = 'x') => Object.defineProperty(new File([text], path.split('/').at(-1)!), 'webkitRelativePath', { value: path });
  const names = async (...files: File[]) => (await readShelf(files)).posts.map(({ folder, file }) => `${folder}/${file}`);
  expect(await names(...['hugo.toml', 'README.md', 'content/posts/sea.md', 'content/public/fair.md', 'themes/calm/README.md', 'archetypes/default.md', 'public/posts/sea/index.html', 'node_modules/a/README.md', '.git/x.md', 'static/sea.png'].map((path) => at(`blog/${path}`)))).toEqual(['blog/content/posts/sea', 'blog/content/public/fair']);
  // Without a generator these are folders like any other, and what is left alone is better than nothing.
  expect(await names(at('vault/public/a.md'), at('vault/README.md'))).toHaveLength(2);
  expect(await names(at('blog/_config.yml'), at('blog/README.md'))).toHaveLength(1);
});

test('files of the same name from two places are both there', async () => {
  const { posts, files } = await readShelf([new File(['One'], 'sea.md'), new File(['Two'], 'sea.md')]);
  expect([posts.map(({ markdown }) => markdown), files.size]).toEqual([['One', 'Two'], 2]);
});

test('names in a zip from a Chinese Windows are read', async () => {
  const packed = Uint8Array.from(atob('UEsDBBQAAAAAAAAAAACpwomlCQAAAAkAAAAMAAAAzsTVwi/T6ry+Lm1k5LiL6Zuo5LqGUEsBAhQAFAAAAAAAAAAAAKnCiaUJAAAACQAAAAwAAAAAAAAAAAAAAAAAAAAAAM7E1cIv0+q8vi5tZFBLBQYAAAAAAQABADoAAAAzAAAAAAA='), (letter) => letter.charCodeAt(0));
  const { files, posts } = await readShelf([new File([packed], 'blog.zip')]);
  expect([[...files.keys()], posts[0]!.markdown]).toEqual([['文章/雨季.md'], '下雨了']);
});
