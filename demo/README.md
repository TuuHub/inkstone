# The demo

`bun run demo` fills a folder of its own, `data/demo`, the first time, and says
how to sign in. What you write in `data` stays as it is. `--fresh` throws the demo
away and makes it again; it comes out the same for everybody.

Every post is an example of somebody using Inkstone for something, and together
they show all it does:

- **湖心亭看雪 / Walden** is where visitors begin: the short text of the first page
  (below). Two who are in it say their own lines while a visitor looks, and an agent
  has found what does not add up in it. The rest is Zhang Dai's and Thoreau's, cut short.
- **老周出轨证据汇编 / The Case Against Neil** is a case file that three
  friends write together, live, for a PDF with a cover, contents and numbered
  exhibits. Comments, suggestions, references and the version history are part of
  the plot.
- **写在这里，发到你自己的网站 / Write here** says what Inkstone does.
- **Attention Is All You Need** is a paper: formulas, works cited, numbers, the
  academic look, and somebody who writes along.
- A trip, a recipe in two languages, a technical post waiting for a yes to an agent,
  a list of books with a reader's comments. The letter from the tenants, the
  unlisted invitation and the guest book go on with the story of the case, and
  tell each other's secrets: change one and look at the others. Drafts stand at every stage, one of them put off until today.
- **周三夜跑 / Wednesday Runners** has a report each week from one template, with
  fields of its own. **民宿入住手册 / House Guide** has pages under pages, put in
  order by hand.
- Notes, a diary, a template and two snippets in `posts/kept`. **作业 1 / Homework 1**
  follows the template for homework.
- One post was deleted by an agent, and a note with the page under it by the owner.
  They are in the trash.

Most posts are in Chinese or in English, whichever a visitor reads. `name.en.md`
beside `name.md` is the English one.

## For those who work on Inkstone

`bench` is filled in with `bun run demo` only, and visitors never see it:

- **One of Everything** has each kind of content in every form it can take. Look
  here after a change to how something is drawn.
- **样样都坏了一点** is a draft in which something is wrong with every block.
- The others are long, titled at length, or in many scripts.

**A new kind of content, or a new form of one, goes into
`bench/one-of-everything.md`**: `tests/demo.test.ts` fails until each is there. It
also has to be in a post for visitors.

**The posts named under `READINGS` in `library.ts` are read out**, and their sound
lies in `speech`. After a change to one of them, `bun demo/speak.ts` with the
address of a speech server makes what is missing.

Nobody in here is real, and neither is anything they did. Pictures, film and sound are not under the licence
of Inkstone: `media/credits.ts` says whose they are and on what terms. The voices
are those of Kokoro 1.1, a free model (Apache 2.0).

## Open to everybody

`demo/compose.yaml` runs the demo as a public server. Each visitor gets a copy of
their own, which is deleted a day after they were last there. The friends in the
first text and the case, and Wren in the paper, are played by `demo/colleague.ts`,
and say so.

Before that they see what Inkstone is: the page in `demo/landing`, at `/` until they
have a copy, and always at `/en`, `/zh` and `/ja`. It is one answer of about 50 KB with the
styles and the first letters inside, so it can be read at once and nothing jumps. All of it
is one screen: scrolling goes down into the water of the stone, and what is said takes turns.
Each screen makes one claim, has three facts for it, and shows each of them in a window that
looks as the app does, so when `Share.tsx` or the top of a post changes, this
should too. At the end the stone fills with ink, which is the way in. The stone is
`ui/water.ts` in `src`, as on the sign-in, over a picture that `ui/stone/stone.ts` makes; the
water all around is `pool.ts`, and who comes flying in is `hands.ts`. The headline can be
written over, and that is then the post they go on with; a line can be put under its text, and
stands there in theirs (`begin` in `visitors.ts`). Its words are in `words.ts`; after a change
to one that is set in a serif, run `letters.py`. Only the demo has
this page. Whoever runs Inkstone comes to their own sign-in.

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
- With `UNSPLASH_ACCESS_KEY` or its Base64 equivalent `UNSPLASH_ACCESS_KEY_BASE64`, a search for pictures asks Unsplash: `demo/relay.ts`.
  Answers are kept for an hour, and a copy gets 20 new ones in that time. Without the
  key, or once Unsplash has had enough, a search finds the demo's own pictures.
- Two backups are kept of each copy that was changed, for as long as the copy is, and
  two more in a drive that is only played: `demo/drive.ts` signs in nowhere and sends
  nothing.

The rules are in `demo/visitors.ts`.
