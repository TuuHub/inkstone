# Agents

Give it the address `https://your-inkstone/mcp`:

- **Claude** and **ChatGPT**: add it as a custom connector.
- **Claude Code**: `claude mcp add --transport http inkstone https://your-inkstone/mcp`,
  then `/mcp` to sign in.
- **Anything else** that speaks MCP over HTTP works the same way.

A page of yours opens, says who asks and where it goes back to, and you choose
what it may do. Change that or disconnect it under Settings, MCP.

A client that cannot open a browser takes a key instead: Settings, MCP,
Connect with a key. It goes in the `Authorization` header as a bearer token.

| It may | |
| --- | --- |
| Read | Posts, and what is said beside them. |
| Suggest | Also comment, and propose changes. The text only changes when you take one. |
| Edit | Also change texts and fields at once, and begin posts. |
| Everything | Also put posts before readers, delete, and change spaces, connections, storage and settings. |

Each of these can also be switched by itself: one that may edit and publish, say,
but not delete.

An agent works in Markdown, with `:::gallery`, `:::callout`, `:::widget` and the
like for what Markdown has no signs for. Its edits go into the open document live, and the
parts it did not touch stay exactly as they were. What you wrote while it worked
stays too, even when it sends the whole text back. Where you both changed the
same paragraph yours stands, and what the agent wanted waits beside it as a
suggestion. One without permission to publish can ask you to.

## Ask it something

A comment in the margin is put to one agent, or to none. Under it you see
whether the agent has it, is looking, or is not listening. To have one listen,
tell it to in your own words, such as "listen for my comments in Inkstone and
answer each as it comes". It then does one of these:

- It subscribes to the event `comment.created` of
  [MCP Events](https://modelcontextprotocol.io/extensions/events/overview), and
  a comment starts a turn of its own. Poll, stream and webhook are all there.
  Which clients can do this is still changing; Claude Code from 2.1.345 wants
  `CLAUDE_CODE_EXPERIMENTAL_MCP_EVENTS=1` and the server added with
  `claude mcp add`. A webhook needs your server to reach the open web.
- It calls the tool `wait_for_comments`, which comes back when there is one.
  Any client can, for as long as its turn lasts.

What was said while nobody listened waits, and `list_comments` with `for_me`
shows it.
