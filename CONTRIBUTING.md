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
bun run check          # types, and what Oxlint takes for a mistake; what it leaves alone is said in `oxlint.config.ts`
bun test
bun run build
bun run test:browser   # the built demo in Chromium; `bunx playwright install chromium` once
```

`bun tests/storm.ts 1 100` lets lines drop, pages die and the server stop at random while several people write, and looks for every word afterwards. Run it after a change to sync.

`bun run build:edge && bun tests/edge-walk.ts` starts what goes to Cloudflare in its own runtime and walks through it. Run it after a change to what only the edge has.

`bun run test:models` goes through what may never happen, in every order that things can happen in: a post that goes out twice, a word that gets lost. `bun run test:models schedule` takes those with that in their name. When it says that a mistake is not there once, the line it plants that mistake in has changed: write it anew in the `*.mistakes.ts` beside it. What proves the rest is brought by `tests/model/tools.sh`.

`bun tests/api.ts main` says what would break for scripts and agents that others wrote. What is broken on purpose is told in `tests/api.broken.txt`, and in the release.

Once a week CI also runs the browser tests in Firefox and WebKit (`BROWSER=webkit bun run test:browser`), makes the code wrong in hundreds of places to see whether a test notices (`tests/mutants.json`), and has the last release and main asked for the same, to see whether it has come to cost more (`bun tests/load/compare.ts v1.2.0`).

`bun tests/load/fill.ts <folder> 10000` makes a library of ten thousand posts, and `bun tests/load/ask.ts <folder>` starts a server on a copy of it and says what readers, sites, browsers and agents cost it. Compare with `--cwd <another checkout>` before and after a change to what many ask for. It takes [wrk](https://github.com/wg/wrk).

## Adding a package

- First look whether the browser, Bun or something already in `package.json` does it. A few lines of our own are better than a package for a few lines.
- Take the newest major version. If something holds it back, say what in `.github/dependabot.yml`, beside the line that ignores it.
- The app has exact versions, which `bun add` writes by itself. What is published from `packages` has ranges.
- Say in the pull request what the package is for and what you looked at instead.
- When the last use of a package goes, the package goes with it.

## A release

`bun pm version 1.2.0` writes the version into `package.json`, commits it and tags it as `v1.2.0`. Such a tag on main has CI look at all of it once more, and if that passes, builds the image for x86 and ARM and puts it up as `ghcr.io/tuuhub/inkstone`, also as `1.2`, `1` and `latest`, unless a later one has that name. `compose.yaml` asks for `1`, so whatever people have to do something for is a 2.0. The image has with it what it is made of and where it was made, and `gh attestation verify oci://ghcr.io/tuuhub/inkstone:1 --repo TuuHub/inkstone` says whether one is ours. Once it is there, the release on GitHub is made with what was merged since the last one, unless you wrote one yourself. It carries `inkstone-cloudflare.tgz`, which `bun run build:edge` makes, and `cloudflare` deploys. From then on every Inkstone that looks says that the version is out. One with a hyphen, such as `v1.2.0-beta.1`, gets none of those names. While there is no image, `compose.yaml` builds one from main. To try the image from here: `docker build -t ghcr.io/tuuhub/inkstone .`, then `docker compose up -d`.

The same tag puts two packages on npm, `@tuuhub/inkstone-core` and `@tuuhub/inkstone`, under the same version. That in the `package.json` of `packages/core` and `packages/kit` is never used, and `private` there keeps anybody from publishing them by themselves. `bun packages/publish.ts` does it, and only on the commit the tag is on. A trial version is what `npm install` gives until there is a stable one, and later goes by `@beta`. A new package goes up by hand once, with the same command. After that, let npm trust `release.yml`: `npx npm@12 trust github <name> --file release.yml --repo TuuHub/inkstone --allow-publish`. If the workflow does not publish within two days, npm forgets that and has to be told again.

## Where things are

| | |
| --- | --- |
| `packages/core/src/shared` | What both sides agree on: the model, a site's own blocks, words |
| `packages/core/src/server` | The server. `machine.ts` is what is only true with Bun and a disk, `edge.ts` what is only true on Cloudflare |
| `src/client` | The app |
| `src/server` | What starts the server: on a machine, on Cloudflare, and for a link to sign in |
| `cloudflare` | What the button Deploy to Cloudflare copies into somebody's own repository. It builds nothing and takes a release, so whatever it needs of a new version has to come with that |
| `install.sh` | Puts Inkstone on a machine with Docker, in one line |
| `src/parts` | What lies beside the built app: letters for PDF, scripts for other sites, licences |
| `packages/ui` | [What it looks like](packages/ui/README.md): every measure and colour, said once, and the parts everything is made of, with how they look. It knows nothing of the app |
| `packages/import` | [What other places give you to leave with](packages/import/README.md): Ghost, WordPress, folders of Markdown, Word |
| `packages/markdown` | [A page as Markdown for agents](packages/markdown/README.md), and what goes around it |
| `packages/merge` | [What two wrote apart](packages/merge/README.md), brought together |
| `packages/models` | [A model of any maker](packages/models/README.md), asked through the AI SDK. Whatever here asks one goes through it |
| `packages/speech` | [A long text read out](packages/speech/README.md), by whoever has a voice, as one MP3 |
| `packages/text` | [What a post is made of](packages/text/README.md): its blocks, and the same as Markdown, HTML and JSON |
| `packages/tiptap` | [What any Tiptap editor can use](packages/tiptap/README.md) of ours |
| `packages/translate` | [A text in another language](packages/translate/README.md) by a model, and whether it still says what the original says |
| `packages/typst` | [A text on paper](packages/typst/README.md): as Typst, laid out in the browser, and Typst read as Markdown |
| `packages/widgets` | [What a model wrote](packages/widgets/README.md), as a page that runs in a frame, with the libraries it may use |
| `packages/astro`, `packages/site`, `packages/client` | What a site or a script reads the posts with, and does everything else |
| `packages/kit` | [All of these but the core](packages/kit/README.md) as one package, `@tuuhub/inkstone`. Its `exports` say what is in it, and `build.ts` does the rest |
| `packages/core` | [The core](packages/core/README.md), which is Inkstone without the app |
| `packages/core/src/shared/words` | What the interface says in Chinese and Japanese. A new or changed word needs both, or it does not compile |
| `src/manual` | The manual in English and Chinese, shown in the app and on [the website](https://inkstone.tuuhub.com/docs) |
| `demo` | [The demo](demo/README.md) |

The app and the tests say `#core/…` for `packages/core/src/…`, and so for every other package they take something from. The core knows nothing of the app. The parts people can use by themselves know nothing of Inkstone: what is only true here, such as the names of its fields, is handed to them. A new part gets its folder, a line in `exports` of `packages/kit/package.json` and one in its README. What a page may have only one of, such as React or Tiptap, goes among its `peerDependencies`, optional and with any version, since most who install the kit want another part. The rest is built in.

Styles take room, corners, letters, shadows, layers and time from `packages/ui/src/tokens.css` by name. `tests/ui.test.ts` counts what is still written by hand in `styles.css`, and there may only be less of it: after taking some out, lower its numbers. `bun run gallery` shows every measure and part on one page.

Posts, tags and settings travel as small changes with a number each. Texts are [Yjs](https://yjs.dev) documents.

Requests come in through [Hono](https://hono.dev), a file per subject in `packages/core/src/server/doors`. A route names who may use it before it says what it does. In the app, `route.ts` has every address, and links are made with `to` from there; `answers.ts` has what the server is asked while somebody looks at it.

What can be done here by an agent or a script is said once, in the operations of `packages/core/src/server/agents.ts`. `/v1` and its OpenAPI document have each by itself. What each answers is read from the code: after a change to one, `bun run operations` writes `packages/core/src/server/answers.json` and the types of `packages/client` again. Agents get the few verbs of `packages/core/src/server/verbs.ts`, one for each kind of consequence; a new operation goes under one of them, and `tests/verbs.test.ts` fails until it does. Whoever adds a route for the app says in `tests/doors.test.ts` which of them does the same.

## Things to keep to

- Server code outside `machine.ts` runs in both places, so it uses neither `Bun` nor `node:fs`, and starts nothing when a module loads.
- A change to what somebody sees or does comes with the change to its page in the manual, in both languages. A new page is named in `SHELF` in `src/client/docs.ts`; one called like a page of settings gives that page its question mark.
- A new kind of content goes into `demo/bench/one-of-everything.md`. A test asks for it.
- A new setting gets a type, a default and a check in `packages/core/src/shared/model.ts`. Storing and syncing come with that.
- Colours, corners, spacing and letters are custom properties in `packages/ui/src/tokens.css`. What only the app has is at the top of `src/client/styles.css`.
- Demo and test content is made up. Nothing in it is about a real person or site.

## Licence of what you send

By sending a change you agree to section 8 of the [licence](LICENSE): you keep your rights, everybody may use your work under the TuuHub License, and TuuHub may also use it on other terms. Changes to the packages under the MIT licence, which are all but the core, come under that as well.
