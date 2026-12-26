# Backups

Under **Settings, Data**, Inkstone copies the whole database on the server every day or every week, and keeps as many copies as you choose. Press the time of one: **Restore** goes back to it, **Download** takes it with you. It holds your keys, so keep it to yourself.

A copy on the same disk does not help when the disk fails. Add a cloud drive for that.

On Cloudflare there are no such copies. Under **Settings, Data** you can download everything; do that from time to time. To undo what an update did, [take the database back to before it](server.md#back-to-the-version-before).

## Add a drive

Press **Add a drive**. Only the owner can. From then on a backup goes there as often as chosen above, with your texts, settings and the files on this server. Everything is encrypted before it leaves, and after the first time only what is new is sent.

**Dropbox and OneDrive.** Nothing has to be registered.

1. Press **Sign in** and allow access. The program that asks is called rclone.
2. Your browser then goes to an address that starts with `http://localhost:53682`. The page does not open, and that is as it should be.
3. Copy that whole address, paste it into Inkstone and press **Connect**.

**Google Drive** wants an app of your own. In the [Google Cloud console](https://console.cloud.google.com), make a project, turn on the Google Drive API, set up the consent screen, publish it, and make an OAuth client of the kind **Desktop app**. Type its ID and secret into Inkstone, then go on as above. Inkstone only sees the files it made itself. Keep the client: another one does not see these backups.

**WebDAV** is for Nextcloud, Koofr, Jianguoyun (Nutstore) and many others. Use an app password, not the one you sign in with.

| Service | Address |
| --- | --- |
| Nextcloud | `https://<your server>/remote.php/dav/files/<user>/` |
| Koofr | `https://app.koofr.net/dav/Koofr` |
| Jianguoyun | `https://dav.jianguoyun.com/dav/` |

**S3** is any bucket that only you can read. The one with your pictures is refused.

## The recovery key

It is shown once, when you add a drive. Without it nobody can read the backups, and we cannot help either. Keep it somewhere other than this server, such as a password manager.

If you lost it while the server still runs, choose **New recovery key** in the drive's menu. The old one stops working, and all backups stay.

## Go back

Press the time beside **In the drive**, choose one and press **Restore**. Texts, settings, members and missing files come back. You stay signed in and the drive stays connected. What was there before is kept on the server as `backups/before.db`.

Browsers that still hold newer texts ask whether to bring them in.

## Start again on another server

1. [Install Inkstone](install.md) and sign in.
2. Under **Settings, Data**, add the same drive. Open **More options** and type in the recovery key, and the folder if you had chosen one.
3. Choose a time and press **Restore**.

Keys for speech and Unsplash, and the addresses of [reminders](remind.md), are in no backup. Enter them again.

Without a drive, [take the data folder along](server.md#move-to-another-server).

## What is not in it

Files in a [bucket](storage.md) stay there and are not copied. The key to that bucket is in the backup, so they are found again.

## Without Inkstone

The backups are made by [restic](https://restic.net) and brought there by [rclone](https://rclone.org). With both on any computer:

```sh
rclone config
restic -r rclone:<name>:Inkstone restore latest --target inkstone-data
```

`<name>` is what you called the drive in the first line, and the password is the recovery key, with its hyphens. Move `copy/inkstone.db` one folder up, and `inkstone-data` is a data folder Inkstone starts with.

## If it does not work

Inkstone tries again every hour, and what was sent already is not sent again.

| It says | What to do |
| --- | --- |
| The drive is full | Make room there, or keep fewer copies. Those no longer wanted are removed once a week. |
| Signed out by the drive | Choose **Sign in again** in the drive's menu. |
| Some backups are damaged | Disconnect, then add the drive again with another folder. |

There is no **Cloud drive** when Inkstone runs without Docker and `restic` and `rclone` are not installed.
