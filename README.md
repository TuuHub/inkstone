<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/images/dark.webp">
  <img src=".github/images/light.webp" alt="A post open in Inkstone, with the library beside it">
</picture>

# Inkstone

A quiet place to write, and a way out to your own site.

[Try it](https://inkstone.tuuhub.com) · [Install](docs/en/install.md) · [Manual](docs/en/start.md) · [中文手册](docs/zh/start.md)

## What it does

- **Writes anywhere.** Your library is in the browser and on your server at once. Go offline, keep typing, and it catches up later.
- **Shows what readers get.** Pictures, galleries, tables, footnotes and blocks of your own look on the page as they will on your site.
- **Publishes to the site you have.** Next.js, Astro, Hugo, Hexo, or anything that can read JSON. It watches the page until the post is really live.
- **Works with others.** Write in the same text with people, or let Claude and ChatGPT in over MCP. What an agent changes is marked, and can be taken back.
- **Keeps your notes.** Notes live beside your posts and never go out by accident.
- **Stays yours.** One container or your own Cloudflare account. Bring posts from WordPress, Ghost or Markdown, and take everything with you as files.

## Run it

You need Docker.

```sh
git clone https://github.com/TuuHub/inkstone
cd inkstone
# In compose.yaml, set ORIGIN to where you will open it, such as http://localhost:4680
docker compose up -d
docker compose exec inkstone bun build/server/link.js
```

The last line prints a link that signs you in. [Installing Inkstone](docs/en/install.md) covers a real server with HTTPS, and Cloudflare.

## Connect it

| To | Read |
| --- | --- |
| Your site | [Next.js](docs/en/nextjs.md), [Astro](docs/en/astro.md), [Hugo](docs/en/hugo.md), [Hexo](docs/en/hexo.md), [anything else](docs/reference/site.md) |
| An agent | [Agents](docs/reference/agents.md) |
| Your own kinds of content | [Blocks and widgets](docs/reference/blocks.md) |

## Contribute

[CONTRIBUTING.md](CONTRIBUTING.md) says how to run it from source and where things are. Report a security problem [in private](SECURITY.md).

## Licence

Inkstone is source available under the [TuuHub License](LICENSE). Use it, change it and share it freely, also for your own site or that of your company. Selling it, hosting it for a fee and putting it into a commercial product need permission.

The packages in [`packages/`](packages) are [MIT](packages/site/LICENSE), so that they can go into any site. Work by others is listed in [THIRD_PARTY.md](THIRD_PARTY.md).
