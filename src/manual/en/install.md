# Installing Inkstone

Pick where it is to run. Both ways give you the same Inkstone, and take a few minutes.

| | [On Cloudflare](#on-cloudflare) | [On a server, with Docker](#on-a-server-with-docker) |
| --- | --- | --- |
| You need | An account at Cloudflare and one at GitHub or GitLab | A machine that is always on, and a domain name |
| Your texts are | In your Cloudflare account | On that machine |
| Backups | By hand: download everything | A copy a day, also to your [cloud drive](backups.md) |

To look at it first, do [the next step](#try-it-on-your-computer) and nothing else.

## Try it on your computer

With [Docker](https://docs.docker.com/get-started/get-docker/) running:

```sh
curl -fsSL https://raw.githubusercontent.com/TuuHub/inkstone/main/install.sh | sh
```

When it asks for an address, press Enter. The last thing it prints is a link: open it, and you are in. It works once, for an hour.

It makes a folder named `inkstone` where you are, and the commands below are for that folder. On Windows, run it inside WSL, or go [by hand](#by-hand).

To open it from your phone or another computer at home, put that machine's own address into the file `.env` there, and run `docker compose up -d` again:

```sh
ORIGIN=http://192.168.1.20:4680
LISTEN=4680
```

Without HTTPS a browser allows no passkeys and does not keep the app for when there is no network, so sign in with a password.

`docker compose down` stops it, and what you wrote is still there the next time.

If the page does not open, `docker compose logs inkstone` says why.

## On Cloudflare

R2, where your pictures go, has to be [switched on](https://dash.cloudflare.com/?to=/:account/r2) in your account once. Cloudflare asks for a payment method there, also for what is free. Then:

1. Press [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/TuuHub/inkstone/tree/main/cloudflare).

2. Sign in, and connect GitHub or GitLab. Cloudflare puts a small repository there that brings Inkstone in.

3. For `LINK_KEY`, make up a password of 12 characters or more and keep it. The rest can stay as it is.

4. Open the address you are given. The first page asks for that key, so that nobody else can take your Inkstone, and makes your account. Right after the first deploy the address may answer with an error for a minute.

One upload can be 100 MB at most, or 200 MB on a Business plan. That is Cloudflare's limit.

### What it costs

Nothing. Cloudflare's free tier carries three people who write for four hours each and 15,000 pages read, all in one day, and about half of it is left then. What else runs in your account shares it.

Should a day's share ever be used up, Inkstone rests until 00:00 UTC and says so. On the free plan no bill comes of it. What you write in a page that is open stays in your browser until then, and goes up by itself.

Only R2, where the files are, could cost anything: beyond 10 GB, or beyond what it lets be done in a month for nothing, which is ten million files read and about a million put there. On the free plan a day has no requests for that many readers. Inkstone takes no more files once it has 10 GB. If you would rather pay for more, or something else in your account needs some of the room, set [`MEDIA_GB`](server.md#settings-from-outside).

### An address of your own

Do this before you add passkeys: they belong to one address. In the Cloudflare dashboard, open your Worker, then **Settings**. Add the address as a custom domain, and a variable named `ORIGIN` with the whole of it, such as `https://write.example.com`.

### Pictures from an address of their own

Only worth it for a site with many readers: each picture they look at is a request, and this takes all of those off the day's share. In the Cloudflare dashboard, open the bucket under R2, then **Settings**, and connect a custom domain such as `media.example.com`. Then add a variable named `MEDIA_URL` with `https://media.example.com` to your Worker. Published posts load their pictures, films and sound from there from then on. PDFs and SVGs still come through Inkstone.

A file you throw out may still open at that address for a while, as Cloudflare keeps copies near your readers.

### From the command line

To change something in Inkstone itself, deploy it from its source. You need [Bun](https://bun.sh):

```sh
git clone https://github.com/TuuHub/inkstone
cd inkstone
bun install
bunx wrangler login
bunx wrangler r2 bucket create inkstone-media
bun run deploy
bunx wrangler secret put LINK_KEY
```

## On a server, with Docker

1. Point a domain name such as `write.example.com` at the server. Inkstone needs a name of its own, and not a path such as `example.com/write`.

2. On the server, run this with your own address:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/TuuHub/inkstone/main/install.sh | sh -s -- write.example.com
   ```

3. Open the link it prints.

It sees to HTTPS by itself, with [Caddy](https://caddyserver.com), and offers to install Docker where that is missing. Run it again in the same place to update.

### With a web server you have

If something else already answers on port 80 or 443, the script says so and leaves HTTPS to it. Let that pass your address on to port 4680 of the machine, WebSockets too. With Caddy it is this in `/etc/caddy/Caddyfile`:

```
write.example.com {
  reverse_proxy 127.0.0.1:4680
}
```

### By hand

What the script does, without it:

```sh
mkdir inkstone && cd inkstone
curl -O https://raw.githubusercontent.com/TuuHub/inkstone/main/compose.yaml
echo 'ORIGIN=https://write.example.com' > .env
echo 'COMPOSE_PROFILES=https' >> .env     # HTTPS by Caddy. Leave it out behind a web server of your own.
docker compose up -d
docker compose exec inkstone bun build/server/link.js
```

### On Coolify, Dokploy and others like them

Give them [compose.yaml](https://raw.githubusercontent.com/TuuHub/inkstone/main/compose.yaml), port 4680, and two variables: `ORIGIN`, the whole address with `https://`, and `LINK_KEY`, a password of 12 characters or more that you make up. The first page asks for that key, so you need no command line.

## The first time you open it

One page asks for your name, your email and a password, or a passkey in its place. The email is only what you sign in as; no mail is sent. The site is called Inkstone until you give it another name under **Settings, Sites**.

Then press `C` and write something. Until a site is connected, what you publish appears at `/read`, on Inkstone itself.

## Next

Bring your posts to your site: [Next.js](nextjs.md), [Astro](astro.md), [Hugo](hugo.md) or [Hexo](hexo.md). Bring in [what you already have](transfer.md). And before long, see to [backups](backups.md).
