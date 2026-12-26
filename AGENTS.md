# For agents

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you change anything: how it is built, the things to keep to, and what no test sees.

- Before you send a change: `bun run check`, `bun test`, `bun run build`. After a change to what people see, also `bun run test:browser`, and look at it yourself.
- When a rule of `tests/rules.test.ts` or a count of `tests/ui.test.ts` stops you, write what it names instead. Do not raise a number to get past it.
- When you are told of a mistake that was made before, mend it and ask whether a test could have seen it. If so, add that test in the same change.
- Search `packages/ui` before you draw a part, and `packages/ui/src/tokens.css` before you write a measure.
