# 用接口对接

网站能向 Inkstone 要什么、会得到什么。用 Next.js、Astro、Hugo、Hexo 做的网站，[教程](start.md)和[现成的包](https://github.com/TuuHub/inkstone/tree/main/packages)已经替你做好了这些。

## 读取文章

你的网站要做三件事：

1. **读取文章。** `GET /api/site/posts` 列出已发布的文章，`GET /api/site/posts/{id 或 slug}` 取其中一篇，都要带上 `Authorization: Bearer <访问密钥>`。一篇文章里有每种语言的 HTML 和 Markdown、标签、署名，以及网页头部需要的全部信息。加上 `?parts`，正文还会按顺序拆开给你：`styles` 是样式，`parts` 里每段有 `html`，意思不变时有 `markdown`，模块则有 `module`：`{ "name": "eatery", "fields": { "score": 4 } }`。加上 `?clean`，正文还会有 `clean`：[给 Agent](sites.md#给-agent-的文章) 的标准 Markdown，不带 Inkstone 自己的写法。网站关掉这一项时没有它。加上 `?brief`，列表里就不带正文。列表都有 `ETag`，下次放在 `If-None-Match` 里发回来，没有变化时只回一个空的 304。文章的 `former` 是它用过的旧网址，用旧网址也能取到文章：返回的 `slug` 和你请求的不一样时，把读者带到新网址去。`visibility` 是 `public`；不进列表的是 `page` 和 `unlisted`。`fields` 里是[自定义字段](sites.md#自定义字段)的内容：数字就是数字，开关是 true 或 false，列表就是列表，没填的不会出现。
2. **说明显示的是哪一版。** 把文章的 `release` 写进网页：`<meta name="inkstone-release" content="…">`。Inkstone 靠它判断这一版有没有上线。
3. **核对是谁在调用。** 部署钩子不只是触发部署时才需要：请求头 `X-Inkstone-Signature` 是 `sha256=` 加上用访问密钥对请求正文算出的 HMAC-SHA256。

列表里最新的在前。如果空间是[手动排序](notes.md#手动排序)的，就按排好的顺序给，`under` 是上一层那篇的 `id`。只改顺序不会调用部署钩子，网站下次构建时才会拿到新的顺序。

需要构建的网站，构建失败时可以告诉 Inkstone：`POST /api/site/releases/{release}`，内容是 `{ "state": "failed", "error": "…" }`。

## 付费内容

文章的 `access` 说明谁能读全文：`public` 是所有人，`members` 是注册过的读者，`paid` 是付费的读者。不是 `public` 时，正文的 `html`、`markdown`、`headings`、`parts` 和 `clean` 都只到[付费分隔线](publish.md#付费内容)为止，也没有 `audio`。网站不认得这些，显示的也只是免费部分。

加上 `?paid`，取一篇或者取列表时，这样的正文会多出 `paid`，里面是全文的 `html`、`markdown`、`headings` 等等。只在服务器上这样请求，而且先确认读者有权限；结果不要放进别人也会读到的缓存。

搜索引擎看到的比全文少，要按 [Google 的要求](https://developers.google.com/search/docs/appearance/structured-data/paywalled-content)告诉它原因，用 `access` 就能判断：

```json
{ "@type": "BlogPosting", "isAccessibleForFree": false,
  "hasPart": { "@type": "WebPageElement", "isAccessibleForFree": false, "cssSelector": ".paywall" } }
```

## 放行 Inkstone

Inkstone 也会打开你公开的网页：看文章有没有上线，把草稿放进去预览，还有做链接卡片。如果你的网站不让程序访问，可以靠三个请求头认出它：

- `User-Agent` 是 `inkstone`。
- `X-Inkstone-Time` 是当时的时间，从 1970 年算起的秒数。
- `X-Inkstone-Signature` 是 `sha256=` 加上用访问密钥算出的 HMAC-SHA256。被签名的是这个时间、一个英文句点和请求的完整网址，比如 `1767225600.https://example.com/blog/rain?inkstone=…`。

签名正确、时间相差不超过五分钟，就放行。给它的要和读者看到的一样，不存在的网页要返回真正的 404。这份回答不要存进给别人用的缓存。

## 用自己的页面显示草稿

不设置的话，预览会借用一篇已发布文章的页面，找到正文的位置，把草稿放进去。在正文最后放一个带 `data-inkstone-release` 的元素，就一定找得到。还没有已发布的文章时，用的是自带的阅读页。想让草稿和网站上显示得完全一样，把显示草稿的页面填到设置、网站、**草稿预览**：`https://example.com/draft/{key}/{lang}`。也可以[由网站自己说明](sites.md#让网站自己说明)。第一个网站也可以[在外面设置](#在外面设置)。

这个页面请求 `GET /api/site/drafts/{key}`，带上 `Authorization: Bearer <访问密钥>`，得到 `{ "post": … }`，格式和已发布的文章一样，照常显示就行。一个 key 只能打开一篇文章，12 小时内有效。这个页面不要缓存，不要让搜索引擎收录，并且要允许你的 Inkstone 把它放进框里。

想在写的时候保持滚动位置，页面要和外面的框说几句话：

```js
const editor = 'https://write.example.com';
addEventListener('message', (event) => {
  if (event.origin === editor && event.data === 'inkstone:changed') location.reload();
});
parent.postMessage('inkstone:ready', editor);
```

从不发送 `inkstone:ready` 的页面，会由外面重新加载。

有深浅两种样子的页面可以跟着编辑器走：框的 `window.name` 一开始就是 `inkstone:light` 或 `inkstone:dark`，切换时会用消息发来同样的词。收到后写进 `window.name`，下次加载时还认得。

## HTML 是什么样

模块用的是 Ghost 的类名，很多主题都有它们的样式：`kg-image-card`、`kg-gallery-card`、`kg-video-card`、`kg-audio-card`、`kg-file-card`、`kg-bookmark-card`、`kg-embed-card`、`kg-callout-card`、`kg-toggle-card`（一个 `<details>`）、`kg-button-card`，还有 `kg-width-wide` 和 `kg-width-full`。待办列表和 GitHub 一样，是 `contains-task-list`。自带阅读页的样式在 `packages/core/src/server/reader.ts`，不长，可以抄来开头。

查得到标题的 YouTube 视频发布出去是一张卡片：画面和标题放在一个框里，按下去才变成播放器。在那之前，读者的浏览器只向 YouTube 要画面。标题由 Inkstone 的服务器在发布时去查。订阅源，以及在 `draws` 里写了 `film` 的网站，拿到的仍是播放器。

## 文章之间的链接

指向另一篇文章的链接，在 `html` 和 `markdown` 里都是那篇文章的公开网址，有对应语言时用正文的语言。还没发布的文章不加链接，只有文字。它的网址变了以后，再取一次就行：链接到它的正文和 `ETag` 都会跟着变。

## 图片

`/media/` 下的图片有几种较小的尺寸。`html` 里已经写好 `srcset`，手机不会下载用不到的大图。自己排封面的话，在地址后加 `?w=480`、`?w=800` 或 `?w=1320`。得到的图片不会比原图宽，写别的数字时给的是原图。

文章的 `tags` 里，每个标签都有 `image`，是它的背景图，没有时为空；`imageBy` 是图片的作者。给的总是标签现在的背景图，以前发布的文章也一样。换了背景图，部署钩子会被调用，带着 `"event": "tags"` 和用到这个标签的文章。

同一个地址，浏览器支持 AVIF 就返回 AVIF，不支持就返回 WebP；不指定宽度时返回原文件。网页不用改。响应带有 `Vary: Accept`。Inkstone 前面如果有缓存，可能所有浏览器拿到的都是 WebP。要用上 AVIF，缓存得按 `Accept` 分开保存：Cloudflare 上可以为 `/media/` 建一条 Cache Rule，在里面设置 **Vary**。

矢量图和动图只有原样。放在有公开地址的存储桶里的图片，以及部署在 Cloudflare 上时的所有图片，也只有原样。

## 目录

每个标题都有 `id`，由它的文字生成，中文也可以，所以能直接链接到某一节：`/blog/first-rain#在云里`。每种语言的正文里还有 `headings`，按顺序列出它们：

```json
[{ "id": "在云里", "level": 2, "text": "在云里" }]
```

做目录有它就够了。Hugo、Hexo 和 Astro 会用 Markdown 自己生成。

## 网站上的模块

模块送到时已经画好：每种的样式只出现一次，后面是模块本身，填过的内容也写在上面，想多做点什么可以拿去用。

```html
<style>.ink-block.ink-eatery>.ink-in .eatery-title{…}</style>
<div class="ink-block ink-eatery" data-block="eatery" data-fields="{&quot;name&quot;:&quot;Ah Po&quot;,&quot;score&quot;:4}"><div class="ink-in">…</div></div>
```

有些模块你的网站有自己的样子，可以让它们按写下时的原文送来，比如 `<p>[!eatery name="Ah Po" score=4]</p>`，再由网站来画。在设置的网站里列出它们，或者写在请求里：

| 请求 | 得到什么 |
| --- | --- |
| `GET /api/site/posts/{id}` | 按设置来，没有设置就全部画好。 |
| `?draws=eatery,poem` | 这两种给原文，其余画好。 |
| `?draws=cards` | 图集、提示框这类不带样式。 |
| `?draws=*` | 全部给原文。 |
| `?plain` | 给订阅源和邮件用：没有样式，没有类名，只有所有阅读器都能显示的内容。 |

歌曲叫 `music`，原文是 `[!music id=…]`，填的是 Apple Music 的编号。

模块的样子改过、文章也更新了以后，部署钩子会被调用，带着 `"event": "blocks"` 和涉及的文章。一篇文章发布、取消发布或换了网址时，链接到它的文章也会这样通知。

小组件是一个框，指向 Inkstone 上的页面，各种宽度下的高度都已写好，所以网站只要允许放进来自你的 Inkstone 的框。再加一行，它就会跟着网页切换深浅色，里面展开内容时也会变高：

```html
<script src="https://write.example.com/widgets.js" defer></script>
```

订阅源和邮件里不能运行程序，那里显示的是一个带标题的链接。

## 事件

读者能看到文章以后，[发布通知](sites.md#通知别人)里的地址会收到一个 `POST`：

```json
{
  "type": "post.published",
  "timestamp": "2026-05-01T09:00:12.000Z",
  "data": {
    "site": "Rain",
    "post": {
      "id": "…", "slug": "first-rain", "title": "First rain", "excerpt": "…",
      "url": "https://example.com/blog/first-rain", "lang": "en",
      "translations": [{ "lang": "zh", "title": "初雨", "url": "…" }],
      "tags": ["Weather"], "authors": ["Ada"], "cover": "",
      "published_at": "…", "updated_at": "…", "fields": { "rating": 4 }
    }
  }
}
```

`type` 是 `post.published`、`post.updated`、`post.unpublished`，或者从设置里发的 `test`。改成不公开或页面的文章算作取消发布。取消发布的文章只带 `id`、`slug`、`title` 和 `url`。

签名按照 [Standard Webhooks](https://www.standardwebhooks.com) 的规定，可以直接用它的库来核对：`webhook-signature` 是 `v1,` 加上对 `{webhook-id}.{webhook-timestamp}.{正文}` 算出的 HMAC-SHA256，用 Base64 写出。密钥是给你看过的那一串里 `whsec_` 后面的部分，先用 Base64 解码。

请在十秒内返回任意 2xx。否则会在大约十分钟里再试四次，`webhook-id` 不变，可以用它认出已经收到过的事件。

### 提醒

[提醒](remind.md)里的地址，收到的是在等某个人处理的事，签名和重试的办法相同：

```json
{
  "type": "reminder",
  "timestamp": "2026-05-01T01:00:03.000Z",
  "data": { "kind": "comment", "title": "《初雨》", "body": "Ada 的新批注", "url": "https://write.example.com/p/…" }
}
```

`kind` 是 `due`、`comment`、`agent`、`person`（加入申请）、`late`（未能按时发布）或 `test`。`title` 和 `body` 用那个人在 Inkstone 里选的语言写。

## 朗读

能听的文章，每种有朗读的语言都带着 `audio`：

```json
{ "url": "https://write.example.com/media/….mp3", "seconds": 252.4,
  "parts": [{ "from": 0, "to": 1.6, "begins": "雨季总会再来" }] }
```

`parts` 按顺序列出各段。`begins` 是这一段开头的文字，去掉空格，最多 24 个字，用来在网页上找到它。

除非在设置的**朗读**里选了由主题决定，HTML 开头还会有 `<figure class="ink-speech">`，里面是一个 `<audio controls>`。`?draws=speech` 可以去掉它。再加一行，它就变成一直看得见的播放器，并给正在读的段落加上 `data-being-read`：

```html
<script src="https://write.example.com/speech.js" defer></script>
```

颜色取自周围的文字，背景用 `--ink-paper`，字体用 `--ink-font`。自己绘制播放器的网站，必须注明声音由 AI 合成，这是语音服务的要求。

朗读可能在文章发布以后才做好。这时部署钩子会被调用，带着 `"event": "speech"`。

## 用上主题的颜色

模块会沿用周围文字的字体和颜色，什么都不做也合适。想更贴近你的网站，就在网站自己的样式里多告诉它一些：

```css
body {
  --ink-accent: var(--brand);
  --ink-radius: 4px;
}
```

| 变量 | 是什么 | 不设时 |
| --- | --- | --- |
| `--ink-accent` | 要突出的部分，比如对话里自己这一边 | 文字颜色 |
| `--ink-on-accent` | 突出部分上面的字 | 黑或白，哪个清楚用哪个 |
| `--ink-fill` | 卡片的底色 | 很淡的文字颜色 |
| `--ink-line` | 边框和分隔线 | 淡一些的文字颜色 |
| `--ink-soft` | 次要的字 | 浅一些的文字颜色 |
| `--ink-radius` | 圆角 | `12px` |
| `--ink-font` | 字体 | 和周围一样 |
| `--ink-serif` | 诗歌的字体 | Songti、Noto Serif、Georgia |
| `--ink-space` | 上下的空白 | `1.5em` 到 `2em` |

写在主题设置颜色的地方，或者更里面一层。像上面那样用主题的变量来写，深色模式下会跟着变。它们影响不到框里面。自己做的模块里写 `var(--ink-accent)`，其余交给这张表。

## 分享时的图片

没有封面的文章，分享链接时也有图片，由 [OGIS](https://github.com/bunizao/ogis) 画。样式在设置的网站里选。打开**封面上显示标题**，有封面的文章也会画。这个服务会收到标题、摘要、作者、第一个标签、日期、要画在上面的封面，还有你的名字、标志和强调色；你查看草稿的分享卡片时也会。默认是 `https://og.tuuhub.com`，可以在**全部样式**的**绘制服务**里换成自己的，关掉**分享图**就不用图片。

在**图上内容**里关掉的不会发送。这些都写在地址里，OGIS 的其他选项也可以：`https://og.example.com/api/og?pixelFont=zpix&date=` 指定字体，并去掉日期。

别的服务也行，只要地址里写明什么放在哪里：`https://img.example.com/{title}.png?by={author}`。可以用 `{title}`、`{excerpt}`、`{site}`、`{author}`、`{avatar}`、`{tag}`、`{date}`、`{icon}`、`{accent}`、`{lang}`、代表封面的 `{image}`，以及每一版都会变的 `{ts}`。

网页的 `og:image` 用正文的 `seo.image`：是封面或者这张图，也可能是空的。改了网站的分享图样式或图上内容，大约 20 秒后部署钩子会被调用，带着 `"event": "cards"` 和网站的文章。自己拿 `shareImage` 另做一张，就和属性里的分享卡片不一样了。`shareImage` 始终只是封面。写成文件的网站里它叫 `{share_image}`，Astro 的包里叫 `shareImage`。

## 网址里的日期

文章地址里可以有发布日期，很多 WordPress 网站和新建的 Hexo 网站都是这样：`https://example.com/{year}/{month}/{day}/{slug}/`。这时下面会多出一行时区，因为同一时刻在不同的地方可能不是同一天。

## 文件开头的几行

用 Markdown 文件做的网站，文件开头的几行由 Inkstone 按模板写，在设置、网站、**仓库**里。没有内容的那一行会省掉。

```yaml
title: {title}
date: {date}
tags: {tags}
cover: { image: {cover}, alt: {cover_alt} }
layout: essay
```

可以填的有：`{title}` `{slug}` `{lang}` `{date}` `{updated}` `{description}` `{excerpt}` `{tags}` `{authors}` `{cover}` `{cover_alt}` `{cover_caption}` `{share_image}` `{canonical}` `{featured}` `{noindex}` `{unlisted}` `{access}` `{list}` `{comments}` `{words}`，以及 `{former}`，也就是用过的旧网址，是一个列表。[自定义字段](sites.md#自定义字段)会以自己的名字自动写进去；想放到别的位置，就在那里写 `{fields.rating}`。

不公开的文章，以及没有填**页面地址**时的页面，需要有一行带 `{unlisted}` 或 `{list}`，而且主题认得它。没有的话这些文章不会送过去。

## 在外面设置

第一个网站可以不打开应用就设好：数据文件夹里的 `config.json`，按 `compose.yaml` 里的写法挂载进来；Cloudflare 上则是 `wrangler.jsonc` 里的 `CONFIG`。每一项都可选，应用里设过的优先。

```json
{
  "site": {
    "post": "https://example.com/blog/{slug}",
    "translation": "https://example.com/{lang}/blog/{slug}"
  },
  "draft": "https://example.com/draft/{key}/{lang}",
  "preview": "https://example.com/api/preview"
}
```

部署钩子和访问密钥是环境变量 `SITE_HOOK` 和 `SITE_TOKEN`。

## 网站原有的标记

如果你的网站认得一些不是在 Inkstone 里做的标记，在 `config.json` 里描述它们，写的时候就会检查：

```json
{
  "directives": {
    "map": {
      "kind": "block",
      "attributes": {
        "id": { "required": true, "pattern": "^[a-z0-9-]+$" },
        "zoom": { "pattern": "^\\d+$" }
      },
      "label": "Map",
      "about": "A walk, by the id in its address.",
      "from": "^https://example\\.com/walks/(?<id>[a-z0-9-]+)"
    }
  },
  "code": {
    "chart": { "label": "Chart", "about": "One bar per line.", "start": "Monday: 3" }
  }
}
```

`code` 是网站会画成别的东西的代码块。有 `label` 的会出现在插入菜单里；`about` 和 `start` 告诉 agent 怎么写。`from` 是网址的格式：粘贴这样的网址，或者导入的文章里嵌着它，标记会自动写好，属性取自有名字的分组。这些标记总是原样送出。

## 写的时候看到模块

在 Inkstone 里做的模块，写的时候就能看到样子。只有你的网站才画得出来的，给一个能显示它的地址：

```json
{ "preview": "https://example.com/api/preview" }
```

Inkstone 会请求它：`POST { "html": "<p>[!map id=…]</p>", "lang": "en" }`，HTML 和已发布文章里的一样，带着第一个网站的密钥作为 Bearer 令牌。所以通常只要调用一次网站原本用来显示文章的代码：

| 回答 | 结果 |
| --- | --- |
| `{ "html": "<link rel=\"stylesheet\" href=\"https://…\"><div>…</div>" }` | 用它带来的样式显示，不运行脚本。网址要写完整。深色主题下，外面的页面是 `<html class="dark" data-theme="dark">`。 |
| `{ "frame": "https://…/embed?id=1&theme={theme}", "height": 320 }` | 一个独立的网页，脚本也能运行。它可以给外层发一条带 `height` 的消息来设置高度。 |
| `{ "problem": "There is no such walk." }` | 显示在原文下面，也可以和上面两种一起用。 |

样式和字体可以来自预览的地址和文章的地址。
