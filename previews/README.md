# Previews

Every open pull request runs at an address of its own, as the demo has it: with
content, a copy for each visitor, and nothing of anybody's in it. A new commit
replaces it, and it is gone when the pull request is closed.

1. `.github/workflows/preview.yml` builds the demo and pushes it to the registry
   as `inkstone-preview:pr-<number>`. A comment in the pull request says how far
   it is and where to open it (`comment.sh`).
2. `keep.ts`, on the server, asks GitHub every minute and a half what is open and
   the registry every 15 seconds what is new. It starts that, waits until it is
   healthy, leads its address there, and then stops the one before.
3. `door.ts` lets people in, and lists what is open: the branch, how its workflows
   stand, and its preview. Traefik asks it about every request to a preview.

Half an hour after somebody last used one (`SLEEP`), it is stopped, and takes no memory.
Whoever opens it waits a few seconds until it runs again, with what was written in it.
A tab that lies open in the background keeps none awake and wakes none: load it again.

An address is called after the title, as in `draw-on-a-board-by-hand-inkstone`, and
after the branch where the title has no Latin letters. It stays as it was first,
also when the title is changed.

GitHub runs nothing for one that has conflicts with main, or that nobody pushes to.
Under Actions, Preview, *Run workflow* builds all whose newest commit does not run,
or those whose numbers are given.

GitHub has no key to the server. What comes from a fork is not built: whoever has
read it can push it to a branch here.

## What is let in

- The owner signs in at their own site, `OWNER`, as [IndieAuth](https://indieauth.spec.indieweb.org)
  has it (`owner.ts`). It says who came, and nothing else goes either way.
- The owner invites others under People, with a link that works once. Each makes a
  passkey for `DOOR`. They are written down here alone, so nobody who is invited
  gets into the owner's site, and nobody but the owner can invite.
- Who is in opens all previews. Each of them only gets a cookie of its own, good for
  that one, and even that is taken out before a request goes on. So the code in a
  preview never learns who opened it, and cannot use it elsewhere.
- Removing somebody, or signing out, ends that at once.
- Agents reach `/mcp` and `/v1` of a preview with the key of a copy, as in the demo.
- A preview has a processor and 640 MB. What it writes goes when it does, and one
  that writes more than 512 MB is made anew. It is in a network with nothing but the
  others and Traefik. It can reach the internet, and what the server itself listens
  on. So it is for branches of people who may push here.

## Setting it up

It takes Docker, Traefik with a folder of its own for routes, and a wildcard record
for the domain. Behind Cloudflare it also takes a certificate from there, since each
address would otherwise need a new one.

```sh
cat > .env <<END
DOOR=https://inkstone.example.com
OWNER=https://example.com/oauth/authorize
ADDRESS=https://*-inkstone.example.com
HOOK_SECRET=$(openssl rand -hex 32)
CERT=/etc/dokploy/traefik/dynamic/certificates/previews/cert.pem
KEY=/etc/dokploy/traefik/dynamic/certificates/previews/key.pem
END
docker compose up -d --build
```

A webhook of the repository tells how the workflows stand: to `/hook` at `DOOR`, as
`application/json`, with that secret, for workflow runs alone. Without one it is
seen at most ten minutes later.

An update is `git pull && docker compose up -d --build`: it is done by hand, since
this can do whatever it likes on the server.

`docker compose logs keep` says why one did not start.

To take it all away, `docker compose down`, then remove the containers called
`inkstone-pr-…`, the routes in `inkstone-previews.yml`, and the network
`inkstone-previews`, which Traefik has to be disconnected from first.
