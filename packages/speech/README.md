# @tuuhub/inkstone/speech

Reads a long text out, such as a blog post, and gives you one MP3. Gemini reads, or
OpenAI, or any service of your own that speaks OpenAI's protocol, such as
[Kokoro](https://github.com/remsky/Kokoro-FastAPI). It needs
only `fetch` and `WebSocket`, and runs in Node 22 and later, in Bun and on Cloudflare.

```sh
npm install @tuuhub/inkstone
```

```ts
import { writeFile } from 'node:fs/promises';
import { readAloud } from '@tuuhub/inkstone/speech';

const { mp3, seconds, parts } = await readAloud(text, {
  key: process.env.GEMINI_API_KEY,
  voice: 'Sulafat',
  style: 'Calm and unhurried.',
});
await writeFile('post.mp3', mp3);

parts[1]; // { text: 'The second paragraph…', from: 12.4, to: 31.9 }
```

The text is cut at empty lines, and a long paragraph at the ends of its sentences, since
voices begin to wander after a page. A few pieces are read at one time, and put behind one
another with a breath between. `parts` says when each is heard, so that a page can follow
along. The MP3 has a table on top by which a player can jump at once.

| Option | |
| --- | --- |
| `maker` | `gemini`, which is meant where nothing is said, `openai` or `custom` |
| `key` | Your key. It goes to whoever reads and nowhere else, and never into an error |
| `model` | One of `LINES`, such as `flash` or `flash-lite`, or a model by its own name |
| `voice` | One of `VOICES[maker]`, each with a word for how it sounds |
| `style` | How to read, in words |
| `address` | For `custom`, what stands before `/audio/speech`: `http://localhost:8880/v1` |
| `says` | What is written, and what is said for it: `[['Gunn', '冈恩'], ['重庆', '崇庆']]` |
| `pause` | Seconds of quiet between two pieces, 0.45 where nothing is said |
| `atOnce` | How many pieces are read at one time, 3 where nothing is said |
| `onPart` | Called with each piece once it is there |

Within a line you can ask for `[pause]`, `[whisper]`, `[sigh]` and `[laugh]`, or in Chinese
for `[停顿]`, `[轻声]`, `[叹气]` and `[笑声]`. Whoever cannot do one leaves it out.

A model of OpenAI's that is made for talking may answer a text instead of reading it. What
it says is held against the text, and read again where it strayed.

## Paying only for what changed

`speak` reads one piece and `joinMp3` puts pieces together without making them again. Keep
the pieces, and an edit costs one paragraph:

```ts
import { joinMp3, speak } from '@tuuhub/inkstone/speech';

const sounds = [];
for (const text of paragraphs) {
  let mp3 = await cache.get(text);
  if (!mp3) {
    ({ mp3 } = await speak({ maker: 'gemini', model: 'gemini-3.8-flash-tts', voice: 'Kore', text }, key));
    await cache.set(text, mp3);
  }
  sounds.push(mp3);
}
const { mp3, seconds, times } = await joinMp3(sounds);
```

## When it goes wrong

A piece is tried again where that may help: `speak` takes how often, and after how long, as its last argument, `{ again: 2, wait: 1500 }`. After that, a `SpeechError` says what it was in
`kind`:

| `kind` | |
| --- | --- |
| `key` | The key is not a good one |
| `busy` | Asked too often, or there is nothing left to pay with |
| `unreachable` | No answer |
| `strayed` | It talked, and did not read what it was given |
| `inside` | Your `mayAsk` said no |
| `other` | See `said`, which has the maker's own words |

If people can type in an `address` on your server, pass `mayAsk: (address) => boolean`, and
keep them out of your own network there.

## Also in here

| | |
| --- | --- |
| `priceOf(maker, model, seconds)` | About how many dollars that is, or `null` where nobody knows |
| `secondsOf(text)` | About how long it takes to say, in Chinese, Japanese, Korean or in words |
| `offered(maker, key)` | The models a key can use. With `newestOf(line, names)` you get the newest of a line |
| `toMp3(bytes)` | A WAV of any kind, or an MP3 with covers and tags, as a plain MP3 |
| `splitText`, `pronounced`, `withCues` | What `readAloud` does to a text before it is read |

Gemini, OpenAI and services like it are asked through the [AI SDK](https://ai-sdk.dev), which
is built in. MP3 is made by [lamejs](https://github.com/shijinyu/lamejs), a port of LAME under the LGPL,
which is installed beside this and only loaded where a maker sends a WAV. Everything else here
is MIT. It comes from [Inkstone](https://github.com/TuuHub/inkstone).
