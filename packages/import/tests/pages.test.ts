import { expect, test } from 'bun:test';

import { layOut, readFront, readMarkdown } from '../src/index.ts';

test('a file of Markdown says what it is on top', () => {
  expect(readFront('---\ntitle: "A: b"\ntags: [one, two]\ndraft: true\ncategories:\n  - three\n---\nText').about).toEqual({ title: 'A: b', tags: ['one', 'two'], draft: true, categories: ['three'] });
  const post = readMarkdown('posts/2024-05-01-by-the-sea.md', '# By the sea\n\nIt was ![[shore.png|300]] late.');
  expect(post).toMatchObject({ title: 'By the sea', slug: 'by-the-sea', publishedAt: '2024-05-01T00:00:00.000Z', folder: 'posts', markdown: 'It was ![](<shore.png>) late.' });
});

test('a language keeps its script or region', () => {
  const language = (lang: string) => readMarkdown('sea.md', `---\nlang: ${lang}\n---\nSea`).lang;
  expect(['zh-Hant', 'pt-BR', 'EN', 'en-US-extra'].map(language)).toEqual(['zh-Hant', 'pt-BR', 'en', 'en']);
});

test('what is said of the writer is not said of the post, and words can go over lines', () => {
  const { about } = readFront('---\ntitle: Boxes\ndescription: >-\n  Words over\n  two lines\nauthors:\n  - name: Joel\n    title: Boss\n    url: https://a.b\n  - Ada\ntags: [\n  one,\n  two\n]\ncategories:\n- [web, dev]\ncover:\n  image: /c.png\n  title: inner\n---\nText');
  expect(about).toMatchObject({ title: 'Boxes', description: 'Words over two lines', authors: ['Joel', 'Ada'], tags: ['one', 'two'], categories: ['web', 'dev'], image: '/c.png' });
  expect(readFront('+++\ntitle = "A"\n[params]\ntitle = "B"\nx = 1\n+++\n').about).toMatchObject({ title: 'A', x: '1' });
  const id = 'a'.repeat(32);
  expect(readMarkdown(`Rain ${id}.md`, '# Rain\n\nTags: sea, wind\nCreated: December 1, 2026 10:00 AM\n\nText')).toMatchObject({ title: 'Rain', tags: [{ name: 'sea' }, { name: 'wind' }], markdown: 'Text' });
  expect(readMarkdown(`Rain ${id}.md`, '# Rain\n\nNote: it rains\n\nText').markdown).toBe('Note: it rains\n\nText');
});

test('the quotes, commas and line ends of an export come back as written', () => {
  const title = 'She said "Rain" # 2';
  const excerpt = 'Sea\\shore\nAt noon.';
  const authors = ['Smith, Ada', 'Jo "Bo" Lee'];
  const tags = ['Rain, again', 'Sun # 2'];
  const facts = { chapter: 'Part # 2' };
  const lines = Object.entries({ title, excerpt, authors, tags, facts }).map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
  const post = readMarkdown('sea.md', `---\n${lines.join('\n')}\n---\nWords`);
  expect(post).toMatchObject({ title, excerpt, authors, markdown: 'Words' });
  expect(post.tags.map(({ name }) => name)).toEqual(tags);
  expect(post.more?.facts).toBe(JSON.stringify(facts));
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
    ['::: details More\nIn\n:::', '<details>\n<summary>More</summary>\n\nIn\n\n</details>'],
    ['!!! warning "Watch"\n    One\n\n    Two\n\nAfter', '> [!warning] Watch\n> One\n>\n> Two\n\nAfter'],
    // Obsidian and Notion
    ['Seen %%not seen%% 100%% ^abc12', 'Seen  100%%'],
    ['<aside>\n💡 Mind\n\n</aside>', '> 💡 Mind'],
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

test('a Notion id is separated from the name by any amount of space', () => {
  const name = `Rain   ${'a'.repeat(32)}`;
  expect(readMarkdown(`${name}.md`, 'One').title).toBe('Rain');
  expect(layOut([readMarkdown(`Home/${name}/One.md`, 'One')]).at(-1)?.post?.title).toBe('One');
});
