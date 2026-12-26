# @tuuhub/inkstone/models

Asks a language model, whoever made it, and tells you in one word what went wrong. It is a
thin layer over the [AI SDK](https://ai-sdk.dev), for an app in which people choose the maker,
the model and the key themselves. Runs in Node 22 and later, in Bun and on Cloudflare.

```sh
npm install @tuuhub/inkstone
```

```ts
import { say, troubleFrom } from '@tuuhub/inkstone/models';

const model = { maker: 'anthropic', model: 'claude-sonnet-5-6', key } as const;
try {
  await say(model, { messages: [{ role: 'user', content: 'What rhymes with rain?' }] });
} catch (error) {
  troubleFrom(error, key); // { kind: 'busy', said: 'You exceeded your current quota' }
}
```

`maker` is one of `openai`, `anthropic`, `google`, `deepseek`, `openrouter` and `custom`. That
is any service that speaks as OpenAI does, such as [Ollama](https://ollama.com), and takes an
`address`: what stands before `/chat/completions`.

| | |
| --- | --- |
| `say(model, wish)` | What it says. A `wish` has `messages`, and may have `instructions` and a `timeout` |
| `fill(model, wish, schema)` | A form filled in, as a [Zod](https://zod.dev) schema describes it. One that cannot be held to a form is told of it in words |
| `modelOf(model)` | A model for `generateText`, `streamText` and all else of the AI SDK, which you then install as well |
| `troubleFrom(error, key)` | What went wrong, without the key in it |
| `forLog(error)` | The same for a log, since an error of the SDK holds all that was sent |
| `MODEL_MAKERS` | Their names |

| `kind` | |
| --- | --- |
| `key` | The key is not a good one |
| `busy` | Asked too often, or there is nothing left to pay with |
| `missing` | There is no such model |
| `unreachable` | No answer |
| `inside` | Your `mayAsk` said no |
| `other` | See `said`, which has the maker's own words |

A few things are seen to that are easy to miss. An answer that sends the key on to somewhere
else is not followed. What models think out loud is left out. OpenAI is told not to keep what
it was asked. If people can type in an `address` on your server, pass `mayAsk: (address) =>
boolean`, and keep them out of your own network there.

MIT. It comes from [Inkstone](https://github.com/TuuHub/inkstone).
