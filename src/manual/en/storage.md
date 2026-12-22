# Storage

**Settings, Data** shows how much room your files take, and what kind they are of.

Pictures, sound, video and other files lie with Inkstone itself until you connect a bucket. Any service that speaks S3 will do. Your texts name files the same way in both cases, so you can change your mind later.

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
| Nothing answers at this address | The S3 address. It is not the public address, and not the page you see in the browser. |
| This key may not read and write here | The key's permissions, and whether it covers this bucket. |
| Files cannot be seen at this address | The public address. Public access may still be off at your provider. |

## Stop using a bucket

Choose the server under **Store files in**. New files go to Inkstone again. Files in the bucket stay there and are still read from it, so keep the bucket and its key until you have moved them back.

## Backups

The bucket holds files only, never your texts. Those are in the database, and Inkstone keeps copies of it on the server: every day or every week, and as many as you choose under **Backups**. **Download** takes the last one with you. It holds your keys too, so keep it to yourself. How to go back to a copy is under [Running it](server.md#backups).

On Cloudflare there is nothing to set: it keeps the last 30 days by itself.
