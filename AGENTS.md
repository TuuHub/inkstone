# For agents

[CONTRIBUTING.md](CONTRIBUTING.md) says how to run this and where things are.

- Before you send a change: `bun run check`, `bun test`, `bun run build`, `bun run test:models --changed`. After a change to what people see, also `bun run test:browser`.
- What a test says is how it is done here. Do not raise a number or add an exception to get past it.
- What several do at once, what must be done whole or not at all, and what strangers write gets a model in `tests/model` before it gets its code. `bun run test:models --list` says what there is.
- When you are told of a mistake, mend it and add the test that would have seen it, in the same change. Conventions are not written into documents.
- Search `packages/ui` before you draw a part.
