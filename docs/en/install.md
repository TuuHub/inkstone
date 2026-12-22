# Installing Inkstone

Pick where it is to run. Both ways give you the same Inkstone, and take about a quarter of an hour.

| | On a server, with Docker | On Cloudflare |
| --- | --- | --- |
| You need | A machine that is always on, and a domain name | A Cloudflare account and [Bun](https://bun.sh) |
| Your texts are | On that machine | In your Cloudflare account |
| Backups | A copy a day, which you take elsewhere | Any moment of the last 30 days |

To look at it first, do [the next step](#try-it-on-your-computer) and nothing else.

## Try it on your computer

With [Docker](https://docs.docker.com/get-started/get-docker/) running:

```sh
git clone https://github.com/bunizao/inkstone
cd inkstone
```

In `compose.yaml`, change the line with `ORIGIN` to `ORIGIN: http://localhost:4680`. Then:

```sh
docker compose up -d
docker compose exec inkstone bun build/server/link.js
```

The first line takes a few minutes the first time. The second prints a link: open it, and you are in. It works once, for ten minutes; run the line again for another.

`docker compose down` stops it, and what you wrote is still there the next time.

## On a server, with Docker

1. Point a domain name such as `write.example.com` at the server, and install [Docker](https://docs.docker.com/engine/install/) and [Caddy](https://caddyserver.com/docs/install) on it.

2. Get Inkstone:

   ```sh
   git clone https://github.com/bunizao/inkstone
   cd inkstone
   ```

3. In `compose.yaml`, set `ORIGIN` to the address you will open, with `https://` and no slash at the end. Then start it:

   ```sh
   docker compose up -d
   ```

4. Inkstone listens on port 4680, for the machine itself only. Let Caddy bring it to the outside, with HTTPS. In `/etc/caddy/Caddyfile`:

   ```
   write.example.com {
     reverse_proxy 127.0.0.1:4680
   }
   ```

   ```sh
   sudo systemctl reload caddy
   ```

   Any other web server will do, as long as it lets WebSockets through.

5. Print the link that signs you in, and open it:

   ```sh
   docker compose exec inkstone bun build/server/link.js
   ```

## On Cloudflare

R2 has to be switched on in your account once. After that, with Bun installed:

```sh
git clone https://github.com/bunizao/inkstone
cd inkstone
bun install
bunx wrangler login
```

In `wrangler.jsonc`, set `ORIGIN` to the address you will open. Then:

```sh
bunx wrangler r2 bucket create inkstone-media
bunx wrangler secret put LINK_KEY      # 24 letters or more, that you make up
bun run deploy
curl -X POST https://write.example.com/link -H 'Authorization: Bearer <LINK_KEY>'
```

The last line answers with the link that signs you in. Put `?minutes=` behind the address for one that is good for longer, up to a day.

One upload can be 100 MB at most, or 200 MB on a Business plan. That is Cloudflare's limit.

## The first time you open it

It asks what your site is called, your name and your email, and how you want to come back: with a passkey, or with a password. The email is only what you sign in as; no mail is sent.

Then press `C` and write something. Until a site is connected, what you publish appears at `/read`, on Inkstone itself.

## Next

Bring your posts to your site: [Next.js](nextjs.md), [Astro](astro.md), [Hugo](hugo.md) or [Hexo](hexo.md). Bring in [what you already have](transfer.md). And before long, see to [backups](server.md#backups).
