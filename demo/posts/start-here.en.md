---
title: Write here, publish to your own site
excerpt: What Inkstone does, as a draft that you can edit.
---

Inkstone is a writing app for posts, papers and notes, and it works offline. It [runs serverless on Cloudflare, or on your own server](../docs/install.md). This introduction is open in its editor. **Click anywhere and change it**. Only you will see it.

## Write with a colleague and an agent

Wren is the colleague in this demo, played by a program. Drizzle is an agent that only suggests. All of you can change this paragraph at once:

Last night the rain was very, very heavy.

- [ ] Add a few words to that paragraph, and Wren goes on from there
- [ ] Open Drizzle's suggestion and accept it

Connect Claude or ChatGPT and decide what they may do. Every change shows who made it, and can be undone.

## Write a post

What you write looks the way readers will see it. Pictures, code and tables are under `/`, and Markdown works too. Code that Claude wrote becomes a widget you can use when you paste it:

:::widget {src="../widgets/rings.html" title="Click the water"}
:::

- [ ] Press Enter at the end of this line, then type `/` to see

## Write a paper

Formulas are LaTeX. Type `@` and paste a DOI or an arXiv number to cite a work, or use BibTeX. Figures, tables and formulas number themselves, and `@` refers to them too.

$$
\operatorname{Attention}(Q, K, V) = \operatorname{softmax}\left(\frac{QK^\top}{\sqrt{d_k}}\right)V
$$

- [ ] Click the formula and change a few letters
- [ ] Open [Attention Is All You Need](../p/demo-paper) and write section 2 with Wren

## Publish

Posts go to Next.js, Astro, Hugo, Hexo or a site you built yourself. Without a site, use the pages that come with Inkstone.

- [ ] Press **Publish** at the top right to send this one out

## Everything it does

:::toggle Writing
- **[Writing](../docs/write.md)**: what you see is what readers get, with a slash menu and Markdown
- **Papers**: LaTeX formulas, works cited by DOI, arXiv number or BibTeX, automatic numbers, with no script on the page
- **Pictures**: upload, paste, or search Unsplash
- **More languages**: write two side by side and publish them together
- **Version history**: a copy is kept before each session, to compare and restore
- **Offline**: a copy lives in the browser and syncs once you are back. [Offline mode](../docs/start.md) brings every picture along
- **Focus mode**, typewriter scrolling, smart punctuation, your own font and line width
- **[Blocks](../docs/blocks.md)**: music, books, poems, conversations, and ones you define
:::

:::toggle Publishing
- **[Your site](../docs/sites.md)**: Next.js, Astro, Hugo, Hexo, or over the API
- **Confirmed live**: it reads the public page, and says live once the new version is there
- **Checks first**: a missing title, a picture without alt text, each one click away
- **Scheduling**, for updates to published posts as well
- **Search and sharing**: see the title, description and share image before you publish
- **[Read aloud](../docs/speech.md)**: a synthetic voice reads the post and marks where it is
:::

:::toggle Agents
- **[Connect](../docs/agents.md)**: Claude, ChatGPT and any client that supports MCP
- **Permissions one by one**: allow, ask or refuse editing, publishing, deleting and settings
- **Conventions**: a page for each space that agents read before they write
- **Comments**: hand over a sentence, and get an answer or a suggested edit
- **Clear authorship**: who changed what, listed by agent
:::

:::toggle People and notes
- **Write together**: see each other's cursor, with changes synced at once
- **Share a link**: to one page or a whole space, to read or to comment, with no account needed
- **[Invite](../docs/people.md)**: to one post or to a whole space
- **[Notes](../docs/notes.md)**: kept apart from posts and never published
:::

:::toggle Your data
- **[Where it runs](../docs/install.md)**: serverless on Cloudflare, or one Docker container
- **[Storage](../docs/storage.md)**: the server itself, or a bucket on R2, S3 and others
- **[Import](../docs/transfer.md)**: WordPress, Ghost, Markdown, HTML, or a whole blog by its address
- **[Export](../docs/transfer.md)**: Word, PDF or Markdown, or everything at once with its pictures
- **[Backups](../docs/backups.md)**: daily or weekly, encrypted, to Dropbox, OneDrive, Google Drive and others, sending only what is new
:::

:::button {href="../docs/install.md"}
Install Inkstone
:::
