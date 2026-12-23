# inkstone-client

Write, publish and look after what is in [Inkstone](https://github.com/TuuHub/inkstone)
from a script: everything an agent can do there, with types for what each
operation takes and answers. For a site that shows posts there is
[inkstone-site](../site/README.md).

```ts
import { inkstone } from 'inkstone-client';

const ink = inkstone({ url: 'https://write.example.com', key: process.env.INKSTONE_KEY! });

const { posts } = await ink.list_posts({ status: 'draft' });

const { id } = await ink.create_post({ title: 'Field notes', slug: 'field-notes', markdown: 'It rained.' });
const { published, issues } = await ink.publish_post({ post: id });
```

The key is made under Settings, Members and agents. Give each script one of its
own, with only the abilities and spaces it needs.

It is not on npm yet, so make it from Inkstone itself. That takes [Bun](https://bun.sh),
and `~/script` is where yours is:

```sh
git clone https://github.com/TuuHub/inkstone
cd inkstone/packages/client
bun install && bun run build
bun pm pack --destination ~/script
cd ~/script && npm install ./inkstone-client-0.1.0.tgz
```

The names are those of the [HTTP interface](https://inkstone.tuuhub.com/docs/agents#from-a-script),
so `ink.read_post({ post })` is `POST /v1/read_post`. Your editor lists them all, each
with what it is for. No dependencies, and it runs wherever there is `fetch`: Node, Bun,
Deno, a worker. Not in the page of another site, where everybody could read the key.

## When it is not done

What was not done is thrown as an `InkstoneError`, with a `code` for the script and
a `message` for people.

```ts
import { InkstoneError } from 'inkstone-client';

try {
  await ink.publish_post({ post: 'field-notes' });
} catch (error) {
  if (!(error instanceof InkstoneError) || error.code !== 'waits') throw error;
  // The owner has been asked. The very same call says later what came of it.
}
```

| `code` | |
| --- | --- |
| `waits` | The owner has to say yes first, and has been asked. |
| `refused` `may` | The owner said no, or the key is not allowed to. |
| `missing` | What was named is not there. |
| `invalid` | Something in the request. |
| `key` | Inkstone does not know this key. |
| `unreachable` | No answer from Inkstone, also after three more tries. |

## Once and not twice

A request that got lost on its way is sent again by itself, and still counts once.
For a script that may be started twice, name the request yourself. Within a day, the
same name does the same thing only once:

```ts
await ink.create_post({ title: 'Week 52' }, { once: 'week-52' });
```

The same second argument takes a `signal`, to stop waiting:
`{ signal: AbortSignal.timeout(5000) }`.
