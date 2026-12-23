---
id: demo-build
lang: zh
title: 构建从九分钟降到九十秒
excerpt: 三处改动，按省下的时间排。没有换机器，也没有换工具。
tags: [work]
authors: [yan]
cover: bokeh.jpg
coverAlt: 傍晚，窗上的雨滴映着远处的灯
---

每次提交都要等九分钟，一天提交十几次，等掉两个小时。这周花了一个下午，降到九十秒。改动按省下的时间排。

:::widget {src="../widgets/builds.jsx" title="每一步的耗时，改动前后"}
同一台机器，各跑十次取中位数
:::

## 先装依赖，再复制代码

原来的 Dockerfile 先复制全部代码再装依赖，改一个字，依赖就要重装。换一下顺序，依赖那一层只在锁文件变化时重做：

```dockerfile title="Dockerfile"
FROM oven/bun:1.5
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build
```

这一处省了**四分十秒**。

## 测试分四份同时跑

测试互不依赖，却一直排队。按上次的耗时分成四份，每份差不多长：

```yaml title=".github/workflows/ci.yml"
strategy:
  matrix:
    part: [1, 2, 3, 4]
steps:
  - run: bun test --shard=${{ matrix.part }}/4
```

有两个测试分开以后失败了，它们用了同一个端口。本来就该修。

## 不上传没人看的东西

每次构建都会上传 1.2 GB 的产物。问了一圈，没有人下载过。

> 最快的步骤，是不存在的步骤。

删掉之后，再也没有人问起过它。

:::callout 📌 {color="blue"}
顺序很重要：先量，再改。我一开始以为慢在测试，其实最慢的是装依赖。
:::
