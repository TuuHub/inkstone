import { afterAll, beforeAll, expect, test } from 'bun:test';

import { readShelf } from '../src/index.ts';
import { giveBack, lend } from './parser.ts';

beforeAll(lend);
afterAll(giveBack);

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
