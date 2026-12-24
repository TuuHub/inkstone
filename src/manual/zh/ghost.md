# Ghost

在 Inkstone 里写，文章直接发到你的 Ghost 网站。主题、会员和评论还是 Ghost 的。

需要 Ghost 5 或更高版本。用 Ghost(Pro) 的话，套餐里要有 Custom integrations，Starter 没有。

## 拿到密钥

在 Ghost 后台打开 **Settings › Integrations**，点 **Add custom integration**，名字随便填，比如 Inkstone。里面有两项要用：**API URL** 和 **Admin API key**。

## 连接

在**设置 › 网站**里点**仓库或 Ghost** 旁边的**连接**，选 **Ghost**，把这两项填进去。Inkstone 会先试一下，再从 Ghost 读出文章在哪个网址，不用自己填**文章地址**。

已经在 Inkstone 里发布的文章，点**写入全部文章**就会过去。

## 发布

点**发布**，Ghost 里就有这篇文章，带着标签、封面、摘要和搜索结果里的标题。图片会一起传到 Ghost；视频、音频和文件留在 Inkstone 或存储桶里，读者要能访问到。

- 取消发布以后，它在 Ghost 里变成草稿，不会删掉。
- 每种语言是单独的一篇，译文的网址后面带语言，比如 `rain-en`，还有一个读者看不到的标签 `#en`。
- [页面](publish.md#页面)会成为 Ghost 的页面。
- Ghost 没法把文章藏出列表，所以不公开的文章不会发过去。
- Inkstone 不会让 Ghost 给会员发邮件。

段落、标题、列表、图片这些，在 Ghost 的编辑器里还能照常改。公式、高亮、折叠和 Inkstone 自己的模块，读者看到的一样，但在那边是一块 HTML。

## 在 Ghost 里改过

有人在 Ghost 里改过的文章，Inkstone 不会覆盖，会告诉你。想换成这里的版本，点**重试**。那边的改动目前不会回到 Inkstone。

发布时如果 Ghost 里已经有一篇用同样的网址，也是先告诉你，点**重试**才会换掉它。

## 出了问题

| 看到什么 | 怎么回事 |
| --- | --- |
| Ghost 不接受此密钥 | 用的是 Content API key，或者这个 integration 已经删掉了。要用 Admin API key。 |
| Ghost 的网址是…… | 填的网址会跳转，换成它说的那个。 |
| Ghost 里页面和文章是分开的 | 已发布的文章改成了页面，或者反过来。先在 Ghost 里删掉原来的，再发布一次。 |
| 页面尚未更新 | 网站设成了私密，或者**文章地址**和实际位置对不上。 |

其他情况见[上线失败](publish.md#上线失败)。
