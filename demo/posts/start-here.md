---
id: demo-start
lang: zh
title: 写在这里，发到你自己的网站
excerpt: Inkstone 的介绍，也是一篇可以直接修改的草稿。
authors: [yan]
stage: ready
---

Inkstone 是写笔记和博客的工具。朋友和 AI 能进来一起改，写完直接发到你自己的网站，断网也能写。它可以[无服务器部署在 Cloudflare，也可以装在自己的服务器上](../docs/install.md)。这篇介绍就开在它的编辑器里，**点任何一处都能修改**，仅你可见。

## 一起写

每个人的光标、每处改动都看得见，改动可以撤回。Claude 和 ChatGPT 也能加入，能做什么由你决定。

- [ ] 打开[老周出轨证据汇编](../p/demo-case)，三个闺蜜正在里面写。她们由程序扮演
- [ ] 在同一篇里点开 Agent Drizzle 的建议，选择接受

## 写文章

写的时候，就是读者看到的样子。图片、代码、表格都在 `/` 里，也可以直接用 Markdown。Claude 写的代码粘贴进来，会变成能操作的小组件：

:::widget {src="../widgets/portions.jsx" title="按人数换算用量"}
:::

- [ ] 在这一行末尾按回车，再输入 `/` 看看

## 写论文

公式用 LaTeX。按 `@` 再粘贴 DOI 或 arXiv 编号，就能引用文献，也支持 BibTeX。图、表和公式自动编号，同样按 `@` 引用。

$$
\operatorname{Attention}(Q, K, V) = \operatorname{softmax}\left(\frac{QK^\top}{\sqrt{d_k}}\right)V
$$

- [ ] 点一下公式，改几个字母
- [ ] 打开 [Attention Is All You Need](../p/demo-paper)，和 Wren 一起写第 2 节

## 导出和打印

作业、报告和案卷可以排成 PDF，有四种样式，自带封面、目录和页码。也能导出 Word 和 Typst。

- [ ] 在[老周出轨证据汇编](../p/demo-case)里点**预览**，再选 **PDF**

## 发布

文章可以发布到 Next.js、Astro、Hugo、Hexo，或者自己写的网站。还没有网站，就用 Inkstone 自带的页面。

- [ ] 点右上角的**发布**，把这一篇发出去

## 更多例子

- [带爸妈去山里住两天](../p/demo-trip)：游记，有相册、视频和朗读
- [番茄牛腩，冬天炖一锅](../p/demo-recipe)：菜谱，中英对照
- [构建从九分钟降到九十秒](../p/demo-build)：技术文章，等你批准 Agent 发布
- [今年重读的四本书](../p/demo-books)：书单，有读者批注
- [第 50 周](../p/demo-club-50)：跑团周报，每周沿用同一个模板
- [作业 1](../p/demo-note-homework)：题号自动编排
- [小雅和老周，五月结婚](../p/demo-invite)：请柬，只有拿到链接的人能看
- [全楼第三次致函](../p/demo-letter)：给房东的信，排好版可以直接打印
- [留言簿](../p/demo-guide-guestbook)：民宿手册的一页，建议晚上看

## 全部功能

:::toggle 写作
- **[写作](../docs/write.md)**：所见即所得，斜杠菜单和 Markdown
- **论文**：LaTeX 公式，按 DOI、arXiv 编号或 BibTeX 引用文献，自动编号，页面不需要额外的脚本
- **模板和片段**：作业、报告、周报，标题自动编号，常用的段落存一次就够
- **图片**：上传、粘贴，或者从 Unsplash 搜索
- **多种语言**：两种语言并排写，一起发布
- **历史版本**：每次动笔之前自动存一份，可以对比和恢复
- **断网可写**：内容也存在浏览器里，联网后自动同步。打开[离线模式](../docs/start.md)，图片也全部带上
- **专注模式**、打字机滚动、智能标点，字体和行宽可以调整
- **[模块](../docs/blocks.md)**：音乐、书、诗、对话，也可以定义自己的
:::

:::toggle 发布
- **[接入网站](../docs/sites.md)**：Next.js、Astro、Hugo、Hexo，或者从接口读取
- **确认上线**：查看公开的网页，新版本真的出现才显示已上线
- **发布前检查**：缺少标题、图片没有替代文字，点一下就跳到那里
- **[付费内容](../docs/publish.md)**：插入一条分隔线，往下只有付费或注册的读者能读
- **定时发布**，已发布的文章也可以定时更新
- **搜索和分享**：标题、描述、分享图，发布前就能看到样子
- **[朗读](../docs/speech.md)**：用合成语音读文章，读到哪里标到哪里
:::

:::toggle Agent
- **[连接](../docs/agents.md)**：Claude、ChatGPT，以及任何支持 MCP 的客户端
- **逐项授权**：编辑、发布、删除、设置，各自选择允许、询问或不允许
- **写作约定**：每个空间可以有一篇，Agent 动笔前先读
- **批注**：选中一句话交给它，它回复，或者提出修改
- **标明来源**：谁改了什么，按 Agent 列出
:::

:::toggle 协作和笔记
- **一起写**：看得到彼此的光标，改动马上同步
- **分享链接**：一篇，或者整个空间，对方无需注册，可以只读，也可以批注
- **[邀请](../docs/people.md)**：只开放一篇，或者一个空间
- **[笔记](../docs/notes.md)**：和文章分开存放，不会发布
:::

:::toggle 数据
- **[部署](../docs/install.md)**：无服务器部署在 Cloudflare，或者一个 Docker 容器
- **[存储](../docs/storage.md)**：本机，或者 R2、S3 等存储桶
- **[导入](../docs/transfer.md)**：WordPress、Ghost、Markdown、HTML，Typst，也可以填一个网址，把整个博客搬过来
- **[导出](../docs/transfer.md)**：Word、PDF、Typst 或 Markdown，也可以连同图片一起全部带走
- **[备份](../docs/backups.md)**：每天或每周一次，加密存到 Dropbox、OneDrive、Google Drive 等云盘，只传新增的部分
:::

:::button {href="../docs/install.md"}
安装 Inkstone
:::
