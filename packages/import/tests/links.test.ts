import { expect, test } from 'bun:test';

import { fileFor, finderIn, readMarkdown, relink } from '../src/index.ts';

const post = (path: string, title: string, markdown = '') => readMarkdown(path, `---\ntitle: ${title}\n---\n${markdown}`);

test('a link that names a file leads to its post', () => {
  const sea = post('posts/sea.md', 'By the sea', 'See [[Rain]], [[posts/rain|the rain]], [this](../notes/2024-01-02-harbour.md#Late), [ref]({{< ref "rain.md" >}}), [[Nowhere|gone]], [a file](other.md) and `[[Rain]]`.');
  const posts = [sea, post('posts/rain.md', 'Rain'), post('notes/2024-01-02-harbour.md', 'Harbour')];
  const find = finderIn(posts);
  expect(relink(sea.markdown!, (name) => { const found = find(name, sea.folder); return found && `/${found.post.slug}${found.part ? `#${found.part}` : ''}`; }))
    .toBe('See [Rain](/rain), [the rain](/rain), [this](/harbour#Late), [ref](/rain), gone, [a file](other.md) and `[[Rain]]`.');
  // A line of Obsidian's has no address, and a page of a folder goes by the folder.
  expect(find('Rain#^abc')).toEqual({ post: posts[1]!, part: '' });
  expect(finderIn([post('trips/rome/index.md', 'In Rome')])('../rome/', 'trips/paris')?.post.title).toBe('In Rome');
  expect(find('')).toBeNull();
});

test('a picture is found from where its post lies, or by its name', () => {
  const files = new Map(['posts/img/sea.png', 'static/rain.png', 'attachments/雨.png', 'content/images/2026/12/sea.png'].map((path) => [path, new Blob()]));
  expect(fileFor(files, 'img/sea.png', 'posts')).toBe('posts/img/sea.png');
  expect(fileFor(files, './img/../img/sea.png?w=3', 'posts')).toBe('posts/img/sea.png');
  expect(fileFor(files, '/rain.png', 'posts')).toBe('static/rain.png');
  expect(fileFor(files, '%E9%9B%A8.png', 'posts')).toBe('attachments/雨.png');
  expect(fileFor(files, 'none.png', 'posts')).toBeNull();
  // At the old site there is another of that name.
  expect(fileFor(files, '/content/images/2026/12/sea.png', null)).toBe('content/images/2026/12/sea.png');
  expect(fileFor(files, '/content/images/2020/01/rain.png', null)).toBeNull();
});

test('a picture of the old site goes by its path even when another of its name came first', () => {
  const path = 'content/images/2026/12/sea.png';
  const files = new Map(['sea.png', '12/sea.png', 'images/2026/12/sea.png', path].map((name) => [name, new Blob()]));
  expect(fileFor(files, `/${path}`, null)).toBe(path);
  files.delete(path);
  expect(fileFor(files, `/${path}`, null)).toBe('images/2026/12/sea.png');
  expect(fileFor(files, '/content/images/2025/03/sea.png', null)).toBeNull();
  expect(fileFor(files, 'sea.png')).toBe('sea.png');
});
