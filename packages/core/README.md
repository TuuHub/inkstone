# @tuuhub/inkstone-core

[Inkstone](https://github.com/TuuHub/inkstone) without its interface: posts, notes,
versions, releases, files and agents in one folder, for a program, an agent or an
interface of your own. It is what Inkstone itself runs on. Needs [Bun](https://bun.sh) 1.5.

```sh
bun add @tuuhub/inkstone-core @tuuhub/inkstone
```

```ts
import { inkstone } from '@tuuhub/inkstone-core';
import { inkstone as connect } from '@tuuhub/inkstone/client';

const core = inkstone({ data: 'data', origin: 'http://localhost:4680' });

const ink = connect({ url: core.origin, key: core.key('importer', 'publish') });
await ink.create_post({ title: 'Field notes', slug: 'field-notes', markdown: 'It rained.' });
await ink.publish_post({ post: 'field-notes' });
```

## Ways in

| | |
| --- | --- |
| `/v1` | [Every operation over HTTP](https://inkstone.tuuhub.com/docs/agents#from-a-script), with types in [@tuuhub/inkstone/client](https://github.com/TuuHub/inkstone/tree/main/packages/client) |
| `/mcp` | The same for agents |
| `/api/site` | [What is published](https://inkstone.tuuhub.com/docs/api), for your site |
| `/media` | Pictures, films and sounds |

`core.key(name, may)` makes the key for the first two. `may` is `read`, `suggest`, `write`
or `publish`. Only its hash is kept, so a program can ask for a new one each time it
starts: the one before it is good no more.

## Settings

| | |
| --- | --- |
| `data` | The folder with everything in it. `data` by itself |
| `origin` | Where it is reached from outside |
| `port` | 4680 by itself |
| `pages` | The folder with the pages of the app, which is `dist` after `bun run build` in Inkstone |

Everything else is set as in the app, by the [environment and `config.json`](https://inkstone.tuuhub.com/docs/server#settings-from-outside).

Without `pages` nobody can sign in, nothing that is shared by link can be opened, and there
are no widgets. With them it is all of Inkstone, and `core.link()` gives the address to sign in with.

Each folder belongs to one program at a time. `core.close()` lets go of it.

## Licence

The [TuuHub License](https://github.com/TuuHub/inkstone/blob/main/LICENSE), as for
Inkstone: use it, change it and share it freely, but not for commercial use without
permission. The work of others in it is listed in `dist/licences.txt`. `@tuuhub/inkstone`
is MIT.
