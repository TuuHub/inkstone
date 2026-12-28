# Storage

**Settings, Data** shows how much room your files take, and what kind they are of.

Pictures, sound, video and other files lie with Inkstone itself until you connect a bucket. Any service that speaks S3 will do. Your texts name files the same way in both cases, so you can change your mind later.

On Cloudflare, Inkstone itself takes 10 GB of files unless you [set another limit](server.md#settings-from-outside), as that much [costs nothing](install.md#what-it-costs) there. While all of them lie there, **Settings, Data** shows how much of that is used.

## Pictures

You need not prepare a picture before you add it. One that is larger than a page needs becomes a WebP, 2400 pixels at most on the long side, whether it comes from you, an import or an agent. The original is not kept, so keep your own. Where it was taken is removed.

Readers get it in the size their screen needs, as AVIF where their browser opens that, and as WebP where it does not. The AVIFs are made in the background, so a new picture goes out as WebP for the first minutes. That takes about 450 MB of free memory for a moment. A server with less gives out WebP only.

On Cloudflare the server does not do this. There only the browser makes a picture smaller, before it sends it.

## What takes the room

**Space used** lists your spaces, the largest first. Open one to see its posts and what their files are. A file that two posts share counts in both. **Version history** is what only earlier versions of a post use.

## Free up space

This shows only what there is to do.

- **Large pictures**: **Compress** makes pictures a page has no use for in that size into WebP, 2400 pixels at most on the long side. Their addresses stay the same, so published posts go on showing them. The larger originals are not kept. Pictures that come in now are made smaller by themselves, so these are from before. This needs your own server: on Cloudflare it is not offered.
- **Unused files**: files that no post, comment, version, setting or widget uses, and nothing in the trash either. Only those that have been here for 30 days are offered, and only the owner can delete them. An older backup may still name them.
- **Large videos and audio**: posts with a file of 50 MB or more. Inkstone does not compress these. Compress them yourself, or put them on a video site and embed them.
- **Trash**: empty it, and after 30 days its files count as unused.

## Connect a bucket

1. Make a bucket at your provider.
2. Make a key there that may read and write objects in it.
3. Press **Add bucket** and fill in four things: the S3 address, the bucket, the access key and the secret key.

| Provider | S3 address |
| --- | --- |
| Cloudflare R2 | `https://<account>.r2.cloudflarestorage.com` |
| AWS | `https://s3.<region>.amazonaws.com` |
| Backblaze B2 | `https://s3.<region>.backblazeb2.com` |
| MinIO, Garage, RustFS | Where yours runs, such as `http://minio:9000` |

Inkstone writes a small file, reads it back and deletes it. If that fails, it says which field to look at. From then on new files go to the bucket.

## Files you already have

They stay where they are and go on working. **Move here** brings them into the bucket. If you have used more than one, **Store files in** goes back to any that still holds something.

## Public address

The bucket can stay private: files are then read through Inkstone. If it has an address of its own, such as a domain on an R2 bucket, put that under **More options**. Published posts then load their files from there, even while Inkstone is down.

## If it does not work

| It says | What to look at |
| --- | --- |
| No answer from this address | The S3 address. It is not the public address, and not the page you see in the browser. |
| This key cannot read and write here | The key's permissions, and whether it covers this bucket. |
| Files cannot be opened at this address | The public address. Public access may still be off at your provider. |

## Stop using a bucket

Choose the server under **Store files in**. New files go to Inkstone again. Files in the bucket stay there and are still read from it, so keep the bucket and its key until you have moved them back.

## Backups

The bucket holds files only, never your texts. Those are in the database: see [Backups](backups.md).
