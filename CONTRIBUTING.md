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
```

`bun tests/storm.ts 1 100` lets lines drop, pages die and the server stop at random while several people write, and looks for every word afterwards. Run it after a change to sync.

## Where things are

| | |
| --- | --- |
| `src/shared` | What both sides agree on: the model, blocks, text |
| `src/server` | The server. `machine.ts` is what is only true with Bun and a disk, `edge.ts` what is only true on Cloudflare |
| `src/client` | The app |
| `src/parts` | The libraries a widget may use |
| `packages` | What a site installs to read the posts |
| `docs/en`, `docs/zh` | The manual, also shown in the app |
| `docs/reference` | For those who connect something to Inkstone |
| `demo` | [The demo](demo/README.md) |

Posts, tags and settings travel as small changes with a number each. Texts are [Yjs](https://yjs.dev) documents.

Requests come in through [Hono](https://hono.dev), a file per subject in `src/server/doors`. A route names who may use it before it says what it does. In the app, `route.ts` has every address, and links are made with `to` from there; `answers.ts` has what the server is asked while somebody looks at it.

## Things to keep to

- Server code outside `machine.ts` runs in both places, so it uses neither `Bun` nor `node:fs`, and starts nothing when a module loads.
- A change to what somebody sees or does comes with the change to its page in the manual, in both languages. A new page is named in `SHELF` in `src/client/Docs.tsx`; one called like a page of settings gives that page its question mark.
- A new kind of content goes into `demo/posts/one-of-everything.md`. A test asks for it.
- A new setting gets a type, a default and a check in `src/shared/model.ts`. Storing and syncing come with that.
- Colours, faces and spacing are custom properties at the top of `src/client/styles.css`.
- Demo and test content is made up. Nothing in it is about a real person or site.

## Licence of what you send

By sending a change you agree to section 8 of the [licence](LICENSE): you keep your rights, everybody may use your work under the TuuHub License, and TuuHub may also use it on other terms. Changes to `packages/` come under their MIT licence as well.
