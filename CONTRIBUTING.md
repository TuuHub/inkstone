# Contributing

Bugs and small fixes are welcome as they are. For something larger, open an issue first, so that nobody works for nothing.

## Run it

You need [Bun](https://bun.sh) 1.5 or later.

```sh
bun install
bun run dev     # the app on :4681, the server on :4680
bun run demo    # the same, with something in it
```

Before you send a change:

```sh
bun run check
bun test
bun run build
bun run test:browser   # the built demo in Chromium; `bunx playwright install chromium` once
```

`bun tests/storm.ts 1 100` lets lines drop, pages die and the server stop at random while several people write, and looks for every word afterwards. Run it after a change to sync.

## A release

`bun pm version 1.2.0` writes the version into `package.json`, commits it and tags it as `v1.2.0`. Such a tag on main builds the image for x86 and ARM and puts it up as `ghcr.io/tuuhub/inkstone`, also as `latest`. Once it is there, the release on GitHub is made with what was merged since the last one, unless you wrote one yourself. From then on every Inkstone that looks says that the version is out. One with a hyphen, such as `v1.2.0-beta.1`, stays out of `latest`. While there is no image, `compose.yaml` builds one from main. To try the image from here: `docker build -t ghcr.io/tuuhub/inkstone .`, then `docker compose up -d`.

## Where things are

| | |
| --- | --- |
| `src/shared` | What both sides agree on: the model, blocks, text |
| `src/server` | The server. `machine.ts` is what is only true with Bun and a disk, `edge.ts` what is only true on Cloudflare |
| `src/client` | The app |
| `src/parts` | The libraries a widget may use |
| `packages` | What a site installs to read the posts, and a script to do everything else |
| `src/manual` | The manual in English and Chinese, shown in the app and on [the website](https://inkstone.tuuhub.com/docs) |
| `demo` | [The demo](demo/README.md) |

Posts, tags and settings travel as small changes with a number each. Texts are [Yjs](https://yjs.dev) documents.

Requests come in through [Hono](https://hono.dev), a file per subject in `src/server/doors`. A route names who may use it before it says what it does. In the app, `route.ts` has every address, and links are made with `to` from there; `answers.ts` has what the server is asked while somebody looks at it.

What can be done here by an agent or a script is said once, in the operations of `src/server/agents.ts`. `/v1` and its OpenAPI document have each by itself. What each answers is read from the code: after a change to one, `bun run operations` writes `src/server/answers.json` and the types of `packages/client` again. Agents get the few verbs of `src/server/verbs.ts`, one for each kind of consequence; a new operation goes under one of them, and `tests/verbs.test.ts` fails until it does. Whoever adds a route for the app says in `tests/doors.test.ts` which of them does the same.

## Things to keep to

- Server code outside `machine.ts` runs in both places, so it uses neither `Bun` nor `node:fs`, and starts nothing when a module loads.
- A change to what somebody sees or does comes with the change to its page in the manual, in both languages. A new page is named in `SHELF` in `src/client/docs.ts`; one called like a page of settings gives that page its question mark.
- A new kind of content goes into `demo/posts/one-of-everything.md`. A test asks for it.
- A new setting gets a type, a default and a check in `src/shared/model.ts`. Storing and syncing come with that.
- Colours, faces and spacing are custom properties at the top of `src/client/styles.css`.
- Demo and test content is made up. Nothing in it is about a real person or site.

## Licence of what you send

By sending a change you agree to section 8 of the [licence](LICENSE): you keep your rights, everybody may use your work under the TuuHub License, and TuuHub may also use it on other terms. Changes to `packages/` come under their MIT licence as well.
