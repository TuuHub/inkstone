# @tuuhub/inkstone/translate

Translates a post in Markdown with a model of your choice, and knows later on what changed in
the original. Then it brings the translation up to date, and leaves alone what still holds.

```sh
npm install @tuuhub/inkstone
```

```ts
import { behindOf, marksOf, translate } from '@tuuhub/inkstone/translate';

const model = { maker: 'google', model: 'gemini-3.8-flash', key: process.env.GEMINI_API_KEY } as const;
const blocks = post.text.split(/\n{2,}/);

const chinese = await translate(model, { from: 'en', into: 'zh', title: post.title, text: post.text });
const marks = marksOf(post.title, blocks); // a few letters for each block, to keep beside it
```

The post is edited, and some weeks later:

```ts
const behind = behindOf(marks, post.title, blocks);
// { title: false, changed: [3], gone: 1, moved: false }, or null where nothing changed

if (behind) await translate(model, {
  from: 'en', into: 'zh', title: post.title, text: post.text,
  now: { ...chinese, changed: behind.changed.map((at) => blocks[at]), gone: behind.gone > 0 },
});
```

| Of an order | |
| --- | --- |
| `from`, `into` | Languages, as `en` or `zh-Hant` |
| `title`, `text` | The original |
| `rules` | How you write there, in words: names that stay, how to speak to readers |
| `now` | The translation there is, and what became of the original since |
| `wrong` | Looks an answer over and says what is wrong with it. That goes back to the model once |
| `timeout` | Milliseconds for each try, 5 minutes where nothing is said |

`model` is one of [`@tuuhub/inkstone/models`](https://github.com/TuuHub/inkstone/tree/main/packages/models#readme),
whose `troubleFrom` says why a model could not be asked. An answer that broke off or has
another form is asked for once more, and `null` says that this did not help either.

`@tuuhub/inkstone/translate/behind` has `marksOf` and `behindOf` alone, in less than 1 kB, for
a page that only shows what is out of date.

MIT. It comes from [Inkstone](https://github.com/TuuHub/inkstone).
