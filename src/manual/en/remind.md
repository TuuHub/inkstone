# Reminders

When something waits for you and Inkstone is not open, it tells you: the day of a deferred draft has come, a comment waits for your answer, an agent waits for your yes. You are reminded of what **For you** would show. Reminders are your own, and set under **Settings › Reminders**.

## Where they go

Press **Add**:

- **This browser:** they arrive even when Inkstone is closed. Add each device once. On an iPhone or iPad, first add Inkstone to the Home Screen from Safari's share menu, and open it from there.
- **Bark:** paste the push address that [Bark](https://bark.day.app) shows. A server of your own works too. Tapping a reminder opens the post.
- **Webhook:** the address of a bot in Slack, Discord, Feishu or Lark, where a line appears in the channel. Any other address gets a [signed event](api.md#reminders).

There can be ten, and each gets all of them. **Send a test** in the menu of one shows whether it works.

Notifications in Chrome, Edge and other browsers pass through servers of Google or Microsoft, and do not arrive on a network that cannot reach those. Use Bark or a webhook there.

## When they are sent

- **Drafts due:** at nine in the morning on the day, where you are.
- **New comments:** a minute after they were written. Several on one post become one reminder. You do not hear of what others discuss among themselves.
- **Agent requests:** at once. You say yes or no in Inkstone.

You are also reminded when a scheduled post did not go out. That cannot be turned off.

Nothing is sent while you are looking at Inkstone, nor what you have dealt with in the meantime. For quiet nights, use the focus mode or do not disturb of your system.

## Who can read them

Reminders to a browser are encrypted end to end, so they carry the words of a comment. Bark, chats and webhooks only get the title of the post, and who it was.

Only you can add an address. An agent cannot see or add any, and can only turn on and off what you are reminded of. Addresses are not in backups. A device where you sign out gets no more reminders.
