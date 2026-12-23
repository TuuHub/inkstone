# The demo

`bun run demo` fills a folder of its own, `data/demo`, the first time, and says
how to sign in. What you write in `data` stays as it is. `--fresh` throws the demo
away and makes it again; it comes out the same for everybody.

- **雨季总会再来 / The Rains Come Back** is one article in two languages with a
  bit of everything in its place: widgets, film, sound, a chat, a poem.
- **One of Everything** has each kind of content in every form it can take. Look
  here after a change to how something is drawn.
- **样样都坏了一点** is a draft in which something is wrong with every block.
- Drafts stand at every stage. One is put off for some weeks, one without a day,
  and one was put off until today.
- One was deleted by an agent, and a note with the page under it by the owner. They
  are in the trash.
- The site of **The Gauge** says itself that it wants two numbers of each week, and
  the draft of week 25 cannot go out without one.
- The others are long, titled at length, in many scripts, unlisted, put away,
  changed since they went out, or waiting for a yes to an agent. Three drafts got
  their search description from one, as a single job.

**A new kind of content, or a new form of one, goes into
`posts/one-of-everything.md`**: `tests/demo.test.ts` fails until each is there.

**The posts named under `READINGS` in `library.ts` are read out**, and their sound
lies in `speech`. After a change to one of them, `bun demo/speak.ts` with the
address of a speech server makes what is missing.

Nothing here is about anybody. Pictures, film and sound are not under the licence
of Inkstone: `media/credits.ts` says whose they are and on what terms. The voices
are those of Kokoro 1.1, a free model (Apache 2.0).

## Open to everybody

`demo/compose.yaml` runs the demo as a public server. Each visitor gets a copy of
their own, which is deleted a day after they were last there. Wren, who writes
along in the introduction and in the paper, is played by `demo/colleague.ts`.

```sh
ORIGIN=https://demo.example.com docker compose -f demo/compose.yaml up -d --build
```

- Put something in front that speaks HTTPS. If that is a proxy, name the header
  it puts a visitor's address in as `ADDRESS_HEADER`, such as `CF-Connecting-IP`,
  or all visitors count as one.
- A visitor can write 8 MB and upload nothing. An address gets 60 copies an hour.
  There are 1,200 at most, 300 of them with a page open, and together they take no
  more than 3 GB. When it is full, those who only looked go first, and whoever
  comes waits on a page that lets them in by itself.
- What takes long is done one after another for each visitor, so that nobody keeps
  the others waiting. If one thing still blocks it for ten seconds, the server ends
  and has to be started again: `compose.yaml` does.
- A link to a text opens it for others too. A widget in it is shown there and
  nowhere else.
- Search engines get the first page and the manual, a page for each language. What
  they are told is in `demo/share.ts`; everything else asks to be left out.
- The server asks no address that a visitor names, so sites, buckets, repositories
  and hooks of their own do not connect. Two addresses that lead nowhere are connected
  already, to see how it looks: `demo/elsewhere.ts` answers for them.
  There is also an old blog to bring over, `example.com` in `demo/old-blog.ts`, and
  the page for a new site offers it.
- Nothing is asked that costs money. Some posts have readings made ahead, and nobody
  can leave a key.
- With `UNSPLASH_ACCESS_KEY`, a search for pictures asks Unsplash, and `/unsplash`
  does the same for every Inkstone that has no key: `demo/relay.ts`. Answers are kept
  for an hour, and an address gets 100 new ones in that time. Without the key, or once
  Unsplash has had enough, a search here finds the demo's own pictures.
- Two backups are kept of each copy that was changed, for as long as the copy is, and
  two more in a drive that is only played: `demo/drive.ts` signs in nowhere and sends
  nothing.

The rules are in `demo/visitors.ts`.
