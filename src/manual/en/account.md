# Account

## Face and name

Press your face for five others, and the arrow in the middle for five more. The picture button takes one of your own, and you can also drop it on your face.

You have one face everywhere: at sign-in, beside comments, on your caret, and as the author of posts. An author who has no account here gets one the same way under **Settings, Sites, Authors**.

Choose the language at the top right of the sign-in page, or later under **Settings, Appearance**. The language, the theme and the size of the interface are a matter of the screen in front of you, so each device keeps its own. A new browser begins as you last had it on a device of that kind, and so does one whose data was cleared. All your other choices under **Appearance** and **Writing** go with you to every device, and so does what you folded in the sidebar. Nobody else sees them.

## Passkeys

A passkey lets you in with your fingerprint, your face or your device's PIN. Add one on each device you use, unless your devices already share them, as they do through iCloud Keychain or a password manager.

A passkey belongs to one address. If your Inkstone moves to another, sign in there with a link and add a new one.

## Email and password

A password works where a passkey does not, together with your email. Set either, or both, under **Settings, Account**.

The email is only the name you sign in with. Nothing is ever sent to it, so a password cannot be reset by mail: if you forget it, use a passkey, or see [Locked out](account.md#locked-out).

After five wrong tries, each further one has to wait.

## Another device

**Sign in on another device** makes a code to scan, or a link to copy. It works once, within 10 minutes. Whoever opens it is signed in as you, so do not pass it on.

The list shows where you are signed in. Sign out any device you do not know or no longer have. One that is not used for 90 days is signed out by itself.

## Locked out

Somebody who can run commands on the server can make a link:

```sh
docker compose exec inkstone bun build/server/link.js
```

On Cloudflare, ask with the `LINK_KEY` you made up when you set it up. From any computer:

```sh
curl -X POST https://write.example.com/link -H 'Authorization: Bearer <LINK_KEY>'
```

Open the link in the browser you want to use, then add a passkey or set a new password.
