# Reminders

When a draft is due, a comment arrives or an agent requests approval, you are reminded even while Inkstone is closed. Reminders match what **For you** shows. Each person sets up their own under **Settings, Reminders**.

## Channels

- **This browser:** reminders arrive after Inkstone is closed. Turn it on once per device. On an iPhone or iPad, first choose **Add to Home Screen** in Safari's share menu, then open Inkstone from there and turn it on.
- **Bark:** paste the push address from [Bark](https://bark.day.app). Your own server works too. Tap a reminder to open the post.
- **Webhook:** use the address of a bot in Slack, Discord, Feishu or Lark, and reminders appear as messages in the channel. Any other address receives a [signed event](api.md#reminders).

You can add up to 10, and each receives every reminder. Choose **Send test** in the menu of a channel to check it.

Notifications in Chrome and Edge are delivered by servers of Google and Microsoft. If your network cannot reach them, use Bark or a webhook.

## Timing

- **Drafts due:** at 9 am on the day, in your time zone.
- **New comments:** one minute after a comment is written. Several comments on one post become one reminder. Discussions that do not involve you are left out.
- **Requests to join:** the owner can open the reminder to approve or decline access to a post or space in **For you**.
- **Agent requests:** immediately. Approve or decline in Inkstone.

You are also reminded when a scheduled post is not published on time. This cannot be turned off.

Nothing is sent while you are using Inkstone, or about what you have already dealt with. To keep nights quiet, use Focus or Do Not Disturb on your device.

## Privacy

Reminders to a browser are encrypted end to end and include the text of a comment. Bark, chats and webhooks receive only the title of the post and the name of the person.

Only you can add an address. Agents cannot see or add addresses. They can only turn events on or off. Addresses are not included in backups. A device stops receiving reminders once you sign out there.
