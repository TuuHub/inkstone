---
title: From Nine Minutes to Ninety Seconds
excerpt: Three changes to our build, in order of what they saved. Same machine, same tools.
instead: true
---

Every push took nine minutes to build. At a dozen pushes a day that is two hours of waiting. It took an afternoon to get it down to ninety seconds. Here is what changed, largest saving first.

:::widget {src="../widgets/builds.jsx" title="Time for each step, before and after"}
The same machine, median of ten runs
:::

## Install first, copy the code after

Our Dockerfile copied everything and then installed. Changing one letter meant installing it all again. The other way round, that layer is only rebuilt when the lockfile changes:

```dockerfile title="Dockerfile"
FROM oven/bun:1.5
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build
```

That alone saved **four minutes and ten seconds**.

## Run the tests in four parts

The tests do not depend on each other, and still they queued. They are now split into four parts that take about as long as each other:

```yaml title=".github/workflows/ci.yml"
strategy:
  matrix:
    part: [1, 2, 3, 4]
steps:
  - run: bun test --shard=${{ matrix.part }}/4
```

Two of them failed once they were apart, because they shared a port. That needed fixing anyway.

## Stop uploading what nobody opens

Every build uploaded 1.2 GB of files. I asked around. Nobody had ever downloaded one.

> The fastest step is the one that is not there.

Nobody has asked for them since.

:::callout 📌 {color="blue"}
Measure first, then change. I was sure that the tests were slow. It was the install.
:::
