<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/images/name-dark.webp">
    <img src=".github/images/name-light.webp" alt="Inkstone" width="320">
  </picture>
</h1>

<p align="center"><b>A home for everything you write.</b></p>

<p align="center">An open-source writing workspace for humans and AI. Write privately, collaborate freely, and publish to your own website.</p>

<p align="center">
  <a href="https://github.com/TuuHub/inkstone/actions/workflows/ci.yml"><img alt="Tests" src="https://github.com/TuuHub/inkstone/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://inkstone.tuuhub.com"><img alt="Demo" src="https://img.shields.io/website?url=https%3A%2F%2Finkstone.tuuhub.com&amp;label=demo&amp;up_message=live&amp;down_message=away&amp;labelColor=262523&amp;up_color=6f6a62"></a>
  <a href="LICENSE"><img alt="TuuHub License" src="https://img.shields.io/badge/license-TuuHub_1.0-6f6a62?labelColor=262523&amp;logoColor=white"></a>
  <a href="https://bun.sh"><img alt="Bun" src="https://img.shields.io/badge/Bun-1.5-6f6a62?labelColor=262523&amp;logoColor=white&amp;logo=bun"></a>
  <a href="https://www.typescriptlang.org"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-7-6f6a62?labelColor=262523&amp;logoColor=white&amp;logo=typescript"></a>
  <a href="https://inkstone.tuuhub.com/docs/install"><img alt="Docker" src="https://img.shields.io/badge/Docker-ready-6f6a62?labelColor=262523&amp;logoColor=white&amp;logo=docker"></a>
  <a href="https://inkstone.tuuhub.com/docs/install"><img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers-6f6a62?labelColor=262523&amp;logoColor=white&amp;logo=cloudflareworkers"></a>
  <a href="https://inkstone.tuuhub.com/docs/agents"><img alt="MCP" src="https://img.shields.io/badge/agents-MCP-6f6a62?labelColor=262523&amp;logoColor=white&amp;logo=modelcontextprotocol"></a>
</p>

<p align="center">
  <a href="https://inkstone.tuuhub.com"><b>Try it</b></a> &nbsp;·&nbsp;
  <a href="https://inkstone.tuuhub.com/docs/install">Install</a> &nbsp;·&nbsp;
  <a href="https://inkstone.tuuhub.com/docs">Docs</a> &nbsp;·&nbsp;
  <a href="https://inkstone.tuuhub.com/docs/zh/start">中文文档</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/images/dark.webp">
  <img src=".github/images/light.webp" alt="A post open in Inkstone, with the library beside it">
</picture>

## What it does

- **Publishes to the site you have.** Next.js, Astro, Hugo, Hexo, Ghost, or anything that can read JSON. It watches the page until the post is really live. No site yet? Use the pages that come with it.
- **Shows what readers get.** Pictures, galleries, tables, footnotes and blocks of your own look on the page as they will on your site.
- **Grows into a knowledge base.** Pages inside pages, links that both ends know of, and a search through every title and every text.
- **Works offline.** Your whole library is in the browser too. Without a network you can open any post and keep writing, and it syncs once you are back. [Offline mode](https://inkstone.tuuhub.com/docs/start) brings every picture along too.
- **Works with others.** Write in the same text with people, or let Claude and ChatGPT in over MCP. What an agent changes is marked, and can be taken back.
- **Keeps your notes.** Notes live beside your posts and never go out by accident.
- **Needs no server.** It runs serverless on Cloudflare Workers, in your own account. Or take one Docker container on a machine of yours.
- **Stays yours.** Bring posts from WordPress, Ghost or Markdown, and take everything with you as files.

## Run it

**Without a server**, in your own Cloudflare account:

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/TuuHub/inkstone/tree/main/cloudflare)

**On a server or your own computer**, with Docker. It asks for your address, sees to HTTPS and prints a link that signs you in:

```sh
curl -fsSL https://raw.githubusercontent.com/TuuHub/inkstone/main/install.sh | sh
```

[Installing Inkstone](https://inkstone.tuuhub.com/docs/install) says more about both.

## Connect it

| | |
| --- | --- |
| **Your site** | [Next.js](https://inkstone.tuuhub.com/docs/nextjs) · [Astro](https://inkstone.tuuhub.com/docs/astro) · [Hugo](https://inkstone.tuuhub.com/docs/hugo) · [Hexo](https://inkstone.tuuhub.com/docs/hexo) · [Ghost](https://inkstone.tuuhub.com/docs/ghost) · [any other](https://inkstone.tuuhub.com/docs/api) |
| **An agent** | [Claude, ChatGPT and others, over MCP](https://inkstone.tuuhub.com/docs/agents) |
| **A script** | [Every operation over HTTP](https://inkstone.tuuhub.com/docs/agents#from-a-script), with [a typed client](packages/client) |
| **An interface of your own** | [The core](packages/core): all of Inkstone but the app |
| **Your own content** | [Blocks and widgets](https://inkstone.tuuhub.com/docs/blocks) |

## Contribute

[CONTRIBUTING.md](CONTRIBUTING.md) says how to run it from source and where things are. Report a security problem [in private](SECURITY.md).

## Licence

Inkstone is open source under the [TuuHub License](LICENSE). Use it, change it and share it freely, also for your own site or that of your company. What it does not allow without permission is commercial use: selling it, hosting it for a fee, or putting it into a commercial product.

What goes into other people's sites and scripts is [MIT](packages/kit/LICENSE), and in one package, [@tuuhub/inkstone](packages/kit): for [sites](packages/site), for [Astro](packages/astro) and the [client](packages/client). So is what is useful without Inkstone: [reading](packages/import) what other places let you take away, [merging](packages/merge) what two people wrote apart, [writing a page as Markdown](packages/markdown) for agents, [reading a text out](packages/speech), [translating](packages/translate) it, [asking a model](packages/models) of any maker, [the text of a post](packages/text) in Markdown and HTML, [running](packages/widgets) what a model wrote, [extensions for Tiptap](packages/tiptap), [pages and PDF](packages/typst) by Typst, and [what Inkstone looks like](packages/ui). Work by others is listed in [THIRD_PARTY.md](THIRD_PARTY.md).
