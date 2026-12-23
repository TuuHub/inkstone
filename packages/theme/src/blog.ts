// What is yours to change. The rest follows from it.

export const blog = {
  /** `blog`: a line for each post. `photos`: the pictures come first. `essays`: long texts, set like a book. */
  kind: 'blog' as 'blog' | 'photos' | 'essays',
  name: 'Rain Check',
  /** A picture of whoever writes, small and round, in a `blog`. Leave it empty for none. */
  picture: '/example/cat-face.webp',
  /** A line under the name. */
  line: {
    zh: '阿檐和 Moss 写雨，也写躲雨的人',
    en: 'Moss and Yan write about rain, and about people sheltering from it',
  } as Record<string, string>,
  /** Where it will be. */
  site: 'https://blog.example.com',
  /** The first is that of the front page. One is enough; each other gets a front page of its own, at `/en/`. */
  languages: ['zh', 'en'],
  /** Where a day begins. */
  zone: 'Asia/Shanghai',
  /** Up to so many words, a post is read whole on the front page of a `blog`. */
  short: 100,
  /** How many of the newest posts may be. Older ones are a line like any other. */
  whole: 30,
};
