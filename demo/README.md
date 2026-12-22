# The demo

`bun run demo` fills a folder of its own, `data/demo`, the first time, and says
how to sign in. What you write in `data` stays as it is. `--fresh` throws the demo
away and makes it again; it comes out the same for everybody.

- **雨季总会再来 / The Rains Come Back** is one article in two languages with a
  bit of everything in its place: widgets, film, sound, a chat, a poem.
- **One of Everything** has each kind of content in every form it can take. Look
  here after a change to how something is drawn.
- **样样都坏了一点** is a draft in which something is wrong with every block.
- The others are long, titled at length, in many scripts, unlisted, put away,
  changed since they went out, or waiting for a yes to an agent.

**A new kind of content, or a new form of one, goes into
`posts/one-of-everything.md`**: `tests/demo.test.ts` fails until each is there.

Nothing here is about anybody. Pictures, film and sound are not under the licence
of Inkstone: `media/credits.ts` says whose they are and on what terms.

## Open to everybody

`demo/compose.yaml` runs the demo as a public server. Each visitor gets a copy of
their own, which is deleted a day after they were last there.

```sh
ORIGIN=https://demo.example.com docker compose -f demo/compose.yaml up -d --build
```

- Put something in front that speaks HTTPS. If that is a proxy, name the header
  it puts a visitor's address in as `ADDRESS_HEADER`, such as `CF-Connecting-IP`,
  or all visitors count as one.
- A visitor can write 8 MB and upload nothing. An address gets 20 copies an hour,
  and there are 300 at most.
- The server asks no address that a visitor names, so buckets, repositories and
  hooks do not connect.

The rules are in `demo/visitors.ts`.
