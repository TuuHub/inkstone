# Ghost

Write in Inkstone, and the post goes straight to your Ghost site. Theme, members and comments stay with Ghost.

You need Ghost 5 or later. On Ghost(Pro), the plan has to come with custom integrations, which Starter does not.

## Get the key

In Ghost's admin, open **Settings, Integrations** and press **Add custom integration**. Any name will do, such as Inkstone. You need two things from it: the **API URL** and the **Admin API key**.

## Connect it

Under **Settings, Sites**, press **Connect** beside **Repository or Ghost**, choose **Ghost**, and put both in. Inkstone tries them, and learns from Ghost where its posts are, so there is no **Post address** to fill in.

**Send all posts** brings over what you have published in Inkstone already.

## Publish

Press **Publish**, and the post is in Ghost with its tags, cover, excerpt and title for search results. Pictures are uploaded to Ghost. Video, audio and files stay with Inkstone or in your bucket, and readers have to be able to reach them there.

- A post you unpublish becomes a draft in Ghost. It is not deleted.
- Each language is a post of its own. A translation has its language at the end of its address, such as `rain-en`, and a tag that readers do not see, `#en`.
- A [page](publish.md#pages) becomes a page in Ghost.
- A post with a [paywall](publish.md#paid-posts) goes over whole, for paid members or for all members, and Ghost shows everybody else what is above the line. A post you gave to certain tiers in Ghost stays with them.
- Ghost cannot keep a post out of its lists, so unlisted posts are not sent.
- Inkstone never has Ghost email your members.

Paragraphs, headings, lists, pictures and the like can still be edited in Ghost. Formulas, highlights, folds and Inkstone's own blocks look the same to readers, but are a piece of HTML in Ghost's editor.

## When it was changed in Ghost

It comes back to Inkstone. While Inkstone runs it looks every two minutes, and once more before it publishes. Title, excerpt, titles for search and the text itself are shown like [an agent's changes](write.md#look-over-what-agents-changed): keep them or undo them, then publish.

Where you changed the same paragraph here, yours stays, and the one from Ghost is laid beside it as a suggestion.

Some things have no place here: a new cover, tags, an edited piece of HTML, or a card that Inkstone does not have. Those stay in Ghost, and you are told when you publish. Press **Try again** to replace them with the version from here.

The same goes for a post that Ghost already has at that address. It is only replaced when you press **Try again**.

## If something is not right

| It says | What it means |
| --- | --- |
| Ghost does not take this key | It is the Content API key, or the integration was deleted. Use the Admin API key. |
| Ghost is at … | The address you gave leads elsewhere. Use the one it names. |
| Ghost keeps pages apart from posts | A published post was made a page, or the other way round. Delete the old one in Ghost, and publish again. |
| It was changed in Ghost, and your text has that by now | What came back is in the post, and the version you sent was older. Look at it, and publish again. |
| The page has not changed yet | The site is private, or **Post address** is not where the post really is. |

For anything else, see [if it did not go live](publish.md#if-it-did-not-go-live).
