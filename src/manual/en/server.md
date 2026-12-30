# Running it

What to know once Inkstone runs. How to get there is under [Installing Inkstone](install.md).

## Backups

**With Docker** everything is in the `/data` volume: the database, the files in `media/`, and whole copies of the database in `backups/`: one a day for the last 14 days, unless you choose otherwise under **Settings, Data**. A copy on the same disk does not help when the disk fails: [add a cloud drive](backups.md#add-a-drive), or copy that folder to another machine regularly.

A copy can be [gone back to](backups.md#go-back) from the settings. When Inkstone does not start any more, stop it, put the copy in the place of `inkstone.db`, delete `inkstone.db-wal` and `inkstone.db-shm` if they are there, and start it again.

**On Cloudflare** nothing makes copies by itself, but before a new version changes the library, the point in time is noted, and you can [go back to it](#back-to-the-version-before) for 30 days. That is no backup: download everything from time to time.

On both, **Settings, Data** gives you everything as files. The data folder holds keys, so keep every copy of it to yourself.

## Update

```sh
docker compose pull
docker compose up -d
```

If the first line says that it was denied, there is no finished image yet, and Docker built yours from the source. Then it is `docker compose up -d --build` alone.

You get the newest 1.x. A 2.0 only comes when you ask for it, with `INKSTONE_VERSION=2` in `.env`.

Before a new version touches the library, it is copied into `backups/` as it was, such as `2027-01-12-081500-from-1.2.0.db`. The last three of these stay. If there is no room for one, Inkstone does not start, and says so in `docker compose logs inkstone`.

Where you used the script, running it again in the same place does both.

On Cloudflare, download everything under **Settings, Data** first. Then open your Worker in the dashboard and run its last build again, which takes the newest 1.x. If you deployed from the source, it is `git pull`, `bun install` and `bun run deploy`.

**Settings, Data** says at its end which version runs, and when a newer one is out. When you open that page, the server looks at the [releases](https://github.com/TuuHub/inkstone/releases) on GitHub, once an hour at most, and tells them nothing of your library. While you run a trial version, such as `1.0.0-beta.4`, it also tells you of the next trial. On Cloudflare it only speaks of versions that building again would bring: with `INKSTONE_VERSION` as `1`, the default, nothing of a 2.0. `UPDATES=off` stops that. To hear of a new version by mail, choose **Watch, Custom, Releases** on GitHub.

### From the settings

When a release is available, the owner can choose **How to update** under **Settings, Data**. Copy the image name, version or release tag for your installation. **Set up updates** opens this guide. With an updater connected you get **Update** instead. Confirm once to start it. Nothing updates on its own.

**With Docker**, add two lines to `.env` and run `docker compose up -d`:

```sh
COMPOSE_PROFILES=update
UPDATE_HOOK=/data/update
```

If you already use the `https` profile, write `COMPOSE_PROFILES=https,update`. If your `compose.yaml` has no `update` service, download the [latest one](https://raw.githubusercontent.com/TuuHub/inkstone/main/compose.yaml) first.

A separate container does the update, and restores the previous version if the new one does not start. It controls Docker on this machine, so it has no network access and accepts only a version number. If `INKSTONE_VERSION` is set to an exact version, it is changed to the new one.

**On Cloudflare**, open your Worker in the dashboard, create a hook under **Settings, Builds, Deploy Hooks**, and add its address to the Worker as a secret named `UPDATE_HOOK`. While `INKSTONE_VERSION` holds it to one version there is no button, as building again would bring that one. There is no automatic backup, so export your posts before you update.

**On Coolify**, set `UPDATE_HOOK` to the deploy webhook of the service, and `UPDATE_TOKEN` to an API token with deploy permission.

On Dokploy, use the service’s deployment webhook as `UPDATE_HOOK` if it accepts a POST and pulls the new image. If the panel pins the image, paste the new image name there and redeploy. A rebuild of the same fixed tag keeps the old version. Keep deploy tokens on the server.

From source, run `git fetch --tags origin`, check out the copied tag, run `bun install --frozen-lockfile` and `bun run build`, then restart the service. For Cloudflare from source, run `bun run deploy` after installing. A deployment pipeline can do these steps when called by a hook.

**Anywhere else**, set `UPDATE_HOOK` to an address that starts an update when it receives a POST request. It can also be the path of a file: Inkstone writes the new version number to it, and your script runs `touch <path>.done` when it has finished.

### When something goes wrong

**Log** beside the version copies what happened in this browser lately: which pages were opened and how, what was deleted, and errors. Each line has its level: `INFO` for steps, `WARN` for requests the server turned away and lost connections, `ERROR` for what broke. It has the ids of posts in it, but no names and nothing that was written. It stays in the browser until you copy or send it.

### Back to the version before

With Docker, write the version you had into `.env`, such as `INKSTONE_VERSION=1.2.0`, and run `docker compose up -d`. Usually that is all, and nothing you wrote is lost. Take the line out again to go on with the newest. On Cloudflare it is a variable of the build, and then the last build once more.

If the newer version put something into the library that the older one would damage, the older one does not start, and `docker compose logs inkstone` says so. Then go back to the copy from before the update:

```sh
docker compose stop
docker compose run --rm inkstone bun build/server/back.js
docker compose up -d
```

What you wrote since the update is not in it. It is kept in `backups/before.db`, and a newer Inkstone can open that. You can only go back to 1.0.0 or later.

On Cloudflare, if the older version says on its page that it cannot open the library, or the update damaged something, take the database back to before the update. Deploy the version you want to have first, or the one that runs changes the library again at once. Then ask which points in time were noted, with your `LINK_KEY` and your address:

```sh
curl -X POST -H "Authorization: Bearer YOUR_LINK_KEY" https://write.example.com/back
```

and go back to one of them:

```sh
curl -X POST -H "Authorization: Bearer YOUR_LINK_KEY" "https://write.example.com/back?to=BOOKMARK"
```

The answer says how to undo it. Keep that line: nothing else does. Know what this does:

- What you wrote since that point is gone from the library. Undoing brings it back, for 30 days.
- All of the database goes back, so people you let out and keys you took back since then are in again. Look under **Settings**.
- Pictures and files in the bucket do not go back. One that was deleted since stays deleted.
- A post that was to go out since then may go out again.
- It works for 30 days, for the last five updates, and only for updates made by a version that has this. A version from before cannot do it.

## Report a problem

Press the question mark at the foot of the sidebar, choose **Report a problem**, write what happened and press **Send**. It takes no GitHub account, and your name is not on it. Email addresses, IP addresses, phone numbers, keys and links to other sites are taken out before it is public. `/report` after your own address opens it too. Within an hour it is among the [issues on GitHub](https://github.com/TuuHub/inkstone/issues).

Each of these is added or taken off with a click, and the box shows all that is sent:

- **Device**: the browser, the system, the size of the window, whether it is touched, and the language of the interface.
- **Deployment**: Docker or Cloudflare, the system, the version of Bun, whether there is HTTPS, and what kind of place the files are in. It has no address and no name in it. Only the owner is offered it, and it is public once they send it.
- **Log**: left out at first, except after a page did not load.

A page that did not load has the same button.

To get an answer, press **Continue on GitHub** and send it from your own account. Nothing is taken out there, so read it once more before you submit it. Please report a security problem [in private](https://github.com/TuuHub/inkstone/security/advisories/new).

Beyond that, Inkstone sends no error reports by itself. With `REPORTS=off` only the form on GitHub opens here.

## Move to another address

Change `ORIGIN` in `.env` and run `docker compose up -d`, or [set it on Cloudflare](install.md#an-address-of-your-own). Pictures, faces and links between posts get the new address by themselves. Passkeys belong to the old one: [sign in with a link](account.md#locked-out) and add a new one.

## Move to another server

With a cloud drive, [start again from there](backups.md#start-again-on-another-server). Without one, take the whole folder along. On the old server:

```sh
docker compose stop
docker compose cp inkstone:/data inkstone-data
```

Bring `inkstone-data`, `compose.yaml` and `.env` to the new one, and run this beside them:

```sh
docker compose create
docker compose cp inkstone-data/. inkstone:/data
docker compose run --rm --user root inkstone chown -R bun:bun /data
docker compose up -d
```

The third line lets Inkstone write to what was copied. Everybody signs in as before. Leave the old one off, and delete `inkstone-data` once the new one runs.

## Settings from outside

All of these are optional. On Cloudflare they are vars and secrets.

| Variable | What it is for |
| --- | --- |
| `UNSPLASH_ACCESS_KEY` | Search for [pictures on Unsplash](#pictures-from-unsplash) |
| `ASK_URL`, `ASK_KEY`, `ASK_MODEL` | The [AI model](ai.md), set from here: the whole address of an OpenAI-style chat, such as `https://example.com/v1/chat/completions`, its key and its model |
| `ASK_INSIDE` | Addresses inside your own network that [AI](ai.md) may ask, separated by commas, such as `http://ollama:11434` |
| `SPEECH_INSIDE` | Addresses inside your own network that [speech](speech.md) may ask, separated by commas, such as `http://kokoro:8880/v1` |
| `UPDATES` | `off`: never look for a [newer version](#update) |
| `REPORTS` | `off`: [reporting a problem](#report-a-problem) only opens the form on GitHub |
| `UPDATE_HOOK`, `UPDATE_TOKEN` | What the [Update button](#from-the-settings) calls: an address, with an optional token, or a file path |
| `MEDIA_GB` | On Cloudflare: how many gigabytes of files it takes, 10 if you say nothing, as that much [costs nothing](install.md#what-it-costs). `off`: as many as come |
| `MEDIA_URL` | On Cloudflare: the [bucket's own address](install.md#pictures-from-an-address-of-their-own), such as `https://media.example.com` |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | A [bucket](storage.md) from the start. `S3_REGION`, `S3_PREFIX` and `S3_PUBLIC_URL` if you need them. |

With Docker, a variable that is not in `compose.yaml` yet has to be added there under `environment`. The values of those that are go into `.env`.

A bucket or an AI service connected in the app goes before one set here.

### Pictures from Unsplash

Unsplash search works out of the box. All installations using the built-in key share a quota. To use your own quota, follow these steps. Removing your personal key restores the server key or, if none is set, the shared key.

1. Make an application at [Unsplash](https://unsplash.com/oauth/applications).
2. Copy its **Access Key**. The Secret Key is not needed.
3. Paste it under **Settings, Data**, beside **Access Key**. Only the owner can.

A new key is good for 50 searches an hour. After **Apply for Production** at Unsplash it is 1000.

The key is locked before it is stored, is never shown again, and is in no backup. `lock.key` in the data folder opens it, so keep that file to yourself. You can also configure a server key. On Cloudflare, use a Worker secret. A key entered in the app goes before it. If your host supplies the key as Base64, use `UNSPLASH_ACCESS_KEY_BASE64` instead. Inkstone reads it only when `UNSPLASH_ACCESS_KEY` is empty. Keep both values private.
