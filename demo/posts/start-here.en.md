---
title: Write here, publish to your own site
excerpt: What Inkstone does, as a draft that you can edit.
---

Inkstone is where you write your notes and your blog. Friends and AI can join in, it publishes straight to your own site, and it works offline. It [runs serverless on Cloudflare, or on your own server](../docs/install.md). This introduction is open in its editor. **Click anywhere and change it**. Only you will see it.

## Write together

You see every cursor and who changed what, and any change can be undone. Claude and ChatGPT can join in, and you decide what they may do.

- [ ] Open [The Case Against Neil](../p/demo-case), where three friends are writing right now. A program plays them
- [ ] In the same text, open the suggestion by Drizzle, an agent, and accept it

## Write a post

What you write looks the way readers will see it. Pictures, code and tables are under `/`, and Markdown works too. Code that Claude wrote becomes a widget you can use when you paste it:

:::widget {src="../widgets/portions.jsx" title="Amounts by number of people"}
:::

- [ ] Press Enter at the end of this line, then type `/` to see

## Write a paper

Formulas are LaTeX. Type `@` and paste a DOI or an arXiv number to cite a work, or use BibTeX. Figures, tables and formulas number themselves, and `@` refers to them too.

$$
\operatorname{Attention}(Q, K, V) = \operatorname{softmax}\left(\frac{QK^\top}{\sqrt{d_k}}\right)V
$$

- [ ] Click the formula and change a few letters
- [ ] Open [Attention Is All You Need](../p/demo-paper) and write section 2 with Wren

## Print and export

Homework, reports and case files become a PDF in one of four looks, with a cover, contents and page numbers. Word and Typst work too.

- [ ] In [The Case Against Neil](../p/demo-case), press **Preview**, then choose **PDF**

## Publish

Posts go to Next.js, Astro, Hugo, Hexo or a site you built yourself. Without a site, use the pages that come with Inkstone.

- [ ] Press **Publish** at the top right to send this one out

## More examples

- [Two Days in the Hills with My Parents](../p/demo-trip): a travel post with a gallery, a film and a voice that reads it
- [Tomato Beef Stew for a Cold Evening](../p/demo-recipe): a recipe in English and Chinese
- [From Nine Minutes to Ninety Seconds](../p/demo-build): a technical post that an agent asks you to publish
- [Four Books I Read Again This Year](../p/demo-books): a list with comments by a reader
- [Week 50](../p/demo-club-50): a running club's report, from the same template every week
- [Homework 1](../p/demo-note-homework): questions that number themselves
- [Emma and Neil Are Getting Married](../p/demo-invite): an invitation, only for those with the link
- [Third Letter about the Roof](../p/demo-letter): to the landlord, laid out and ready to print
- [The guest book](../p/demo-guide-guestbook): a page of a guesthouse's handbook, best read at night

## Everything it does

:::toggle Writing
- **[Writing](../docs/write.md)**: what you see is what readers get, with a slash menu and Markdown
- **Papers**: LaTeX formulas, works cited by DOI, arXiv number or BibTeX, automatic numbers, with no script on the page
- **Templates and snippets**: homework, reports, weekly notes, headings that number themselves, and passages you use again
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
- **[Paid posts](../docs/publish.md)**: put in a line, and what is below it is for paying or signed-up readers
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
- **[Import](../docs/transfer.md)**: WordPress, Ghost, Markdown, HTML, Typst, or a whole blog by its address
- **[Export](../docs/transfer.md)**: Word, PDF, Typst or Markdown, or everything at once with its pictures
- **[Backups](../docs/backups.md)**: daily or weekly, encrypted, to Dropbox, OneDrive, Google Drive and others, sending only what is new
:::

:::button {href="../docs/install.md"}
Install Inkstone
:::
