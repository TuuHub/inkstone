# Running it

What to know once Inkstone runs. How to get there is under [Installing Inkstone](install.md).

## Backups

**With Docker** everything is in the `/data` volume: the database, the files in `media/`, and a whole copy of the database for each of the last 14 days in `backups/`. Copy that folder to another machine regularly, a copy on the same disk does not help when the disk fails.

To go back to a copy, stop Inkstone, put the copy in the place of `inkstone.db`, delete `inkstone.db-wal` and `inkstone.db-shm` if they are there, and start it again.

**On Cloudflare** the database can be taken back to any moment of the last 30 days.

On both, **Settings, Import and export** gives you everything as files. The data folder holds keys, so keep every copy of it to yourself.

## Update

```sh
git pull
docker compose up -d --build
```

On Cloudflare it is `git pull`, `bun install` and `bun run deploy`. Make a backup first.

## Move to another address

Change `ORIGIN` and start again. Pictures in your texts get the new address by themselves. Passkeys belong to the old one: [sign in with a link](account.md#locked-out) and add a new one.

## Settings from outside

All of these are optional. On Cloudflare they are vars and secrets.

| Variable | What it is for |
| --- | --- |
| `UNSPLASH_ACCESS_KEY` | Search for pictures on Unsplash |
| `ASK_URL`, `ASK_KEY`, `ASK_MODEL` | A model that answers in the writing help. Any service with an OpenAI-style chat address. |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | A [bucket](storage.md) from the start. `S3_REGION`, `S3_PREFIX` and `S3_PUBLIC_URL` if you need them. |

With Docker, a variable that is not in `compose.yaml` yet has to be added there under `environment`.

A bucket connected in the app goes before one set here.
