# Connect an agent

Give it this address: `https://write.example.com/mcp`

- **Claude** and **ChatGPT**: add it as a custom connector.
- **Claude Code**: `claude mcp add --transport http inkstone https://write.example.com/mcp`, then `/mcp` to sign in.
- **Anything else** that speaks MCP over HTTP works the same way.

A page of yours opens, says who asks and where it goes back to, and you choose what it may do. Change that or disconnect it under **Settings, Members and agents**.

A client that cannot open a browser takes a key instead: press **Create** beside **Access key** there. It goes in the `Authorization` header as a bearer token, and is shown once.

## What it may do

Every agent reads your posts and what is said beside them. The rest you choose for each:

| Row | What it covers |
| --- | --- |
| Edit posts | Changing texts and fields, and beginning posts. With **Suggest** it comments and proposes changes, and the text only changes when you take one. |
| Publish | Putting posts before readers, taking them back, and sharing notes. |
| Delete | Posts, notes, tags, spaces, blocks and comments. Posts and notes go to the trash, which only a person can empty. |
| Change settings | Spaces, sites, blocks, storage, backups and all other settings. |
| Spaces | Which of them it knows of at all. |

**Allow** lets it go ahead, and **Never** keeps it from trying. With **Ask** it can try, but nothing happens until you say yes. A new agent asks before it publishes.

## When it asks

What it would do stands at the top of **For you**, in plain words and with all it gave. **Allow** does it then and there, and **Refuse** ends it. An agent that is waiting hears either way at once, any other when it tries again. An answer is for this one request, and for exactly what you were shown.

Asking to publish a post is said at that post, where you can read it first.

## When it changes many posts

What an agent changes is there at once, and the post stays in **For you** until you keep or revert it. What it did for one matter in several posts is also a single row at the top, in its own words, such as “Search descriptions for the drafts”. **Keep all** and **Revert all** settle every one of them. What you wrote since then stays either way.

You can also tell the agent to take it back. It finds what it did for that matter, and nothing else.

## Writing conventions

A page can say how things are written in a space: the tone, how tags are used, what to avoid. Press **Add** at **Writing conventions**, on the same settings page, choose the space, and write. An agent is given that page before it writes in the space, and again once you change it.

- It is a page like any other, with its history and its comments, and several spaces can share one. Any page you already have will do.
- No agent changes its text. One that would have it otherwise leaves a suggestion there, for you to take or leave.
- An agent can choose the page for a space, or take it away, only with your yes.
- Whoever has the link to a space, or to the pages above this one, does not see it. To show it to somebody, share the page itself.
- With the page deleted there are no conventions, and restoring it brings them back.
- They are about writing. What an agent may do is still what you allowed above.

Whoever may write in the space that keeps the page can change it too, so keep it where that is only you.

A script is not stopped. It finds the text in `conventions` of `list_spaces` and `read_post`.

## How it works

An agent works in Markdown, with `:::gallery`, `:::callout`, `:::widget` and the like for what Markdown has no signs for. Its edits go into the open document live, and the parts it did not touch stay exactly as they were. What you wrote while it worked stays too, even when it sends the whole text back. Where you both changed the same paragraph yours stands, and what the agent wanted waits beside it as a suggestion.

It can draw as well. A diagram it writes as SVG goes into the text as a picture, and you can open that picture as a board to move and change its boxes, arrows and words. The agent can go on working on the same diagram: once it has been edited as a board, it changes it piece by piece instead of drawing it anew, so what you laid out stays where you put it.

One that may do everything can also have posts [read out](speech.md), which costs you money at the speech service. One that may edit can prepare how a post is read. None of them sees the API token or can change the service.

## From a script

An agent has a few tools, such as `find`, `write` and `publish`. A script can do all the same, with an address for each operation and an access key instead of a conversation:

```sh
curl 'https://write.example.com/v1/list_posts?status=draft' \
  -H "Authorization: Bearer $KEY"

curl https://write.example.com/v1/create_post \
  -H "Authorization: Bearer $KEY" \
  -d '{ "title": "Field notes", "markdown": "It rained." }'
```

- `GET /v1` says whose key it is and what it may do. `GET /v1/openapi.json` has every operation with all it takes and answers, for API clients and code generators. For JavaScript and TypeScript there is [a client](https://github.com/TuuHub/inkstone/tree/main/packages/client) with types for all of it.
- What only reads is a `GET`. Everything else is a `POST` with JSON.
- What it may only do with your word answers `202` and waits in **For you**. The same request later says what became of it, and so does `wait_for_comments`, the moment you answer.
- What goes wrong says why: `{ "error": "missing", "message": "There is no such version." }`.
- A request that may be sent twice, such as after a lost connection, takes an `Idempotency-Key` header with a text of your own. For a day, the same key does the same thing only once.

Give each script a key of its own, and only the abilities and spaces it needs.

For an interface of your own there is [the core](https://github.com/TuuHub/inkstone/tree/main/packages/core): all of Inkstone but the app, as a package for Bun.

## Ask it something

A comment in the margin can be put to an agent. Under it you see whether the agent has it, is looking, or is not listening. To have one listen, tell it to in your own words, such as "listen for my comments in Inkstone and answer each as it comes". It then does one of these:

- It subscribes to the event `comment.created` of [MCP Events](https://modelcontextprotocol.io/extensions/events/overview), and a comment starts a turn of its own. Poll, stream and webhook are all there. Which clients can do this is still changing; Claude Code from 2.1.345 wants `CLAUDE_CODE_EXPERIMENTAL_MCP_EVENTS=1` and the server added with `claude mcp add`. A webhook needs your server to reach the open web.
- It waits until there is one. Any client can, for as long as its turn lasts. That way it also hears what you allowed or refused, and when a post it sent out or asked for has reached readers.

What was said while nobody listened is kept. Tell the agent to look for comments put to it.
