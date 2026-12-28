# Publishing

Press **Publish** at the top right, or `⌘⇧P`. Until then nobody else can read the post.

## How far along it is

Under the title a draft says **Idea**, **Writing**, **Revising** or **Ready**. Press the word to change it, or press `S` on a post in a list. **Drafts** is sorted by it, with what is ready on top.

**Defer**, or `D`, takes a draft out of the way until a day you choose, or with no date. On its day it is back among the drafts and in **For you**, and you can be [reminded](remind.md). Its status stays as it was.

To do without these steps, press the word and choose **Turn off status**. That goes for the whole space, whose drafts are just drafts then and can still be deferred. To have them back, go to **Settings** › **Writing**, or to the [settings of the space](notes.md#space-settings).

Once a post is out, the word tells how it stands with your site, and nobody has to set it.

## Before it goes out

Inkstone looks the post over and lists what it finds. Press an entry to go to the place.

- Some things stop a post: no title, a file that is still uploading, a block that is not filled in.
- Others are only worth a look: a `TK` that is still there, a picture without alt text, a title too long for search results, a link to a post that is not published, an English version that still reads like Chinese.
- Below them is what still waits for you: comments without an answer, and agents' changes you have not looked at. They do not stop it either.

The address is made from the title and shown above the button. To choose it yourself, fill it in beside the link sign in the properties first.

`⌘⇧E` shows the post as readers will see it.

## At a time you choose

**Schedule**, beside **Publish**, asks for a day and a time, in the time zone of your device. The post then says when it goes out, and does so by itself, as it stands by then: go on writing until that moment. Changes to a post that is already out can wait for their time in the same way.

Press **Scheduled** to choose another time, to take the time back, or to publish at once. Archiving or unpublishing the post takes the time back too.

It stays in, and says **Did not go out on time** in **For you**, when something is in the way by then, such as an empty title. The same goes for a post that was changed since by an agent or a person who may not publish. Choose the time again, or press **Keep** on what an agent changed, and it goes out as planned.

If Inkstone is switched off at that time, the post goes out as soon as it is back.

## The picture where it is shared

The **share card** in the properties shows what a link to the post looks like in a chat or on social media. The post's cover is used. Without one, a picture with its title is drawn by the service under **Settings, Sites**, **Share images**. To have the title on a cover too, turn on **Title on cover**: there for the whole site, or below the share card for one post. What the picture says is chosen there under **On the image**.

That service is sent the title, description, author, first tag and date, the cover it draws on, and the name, logo and accent colour of your site, also of a draft while you look at its share card. Empty the row to turn it off.

## Until it is live

Your site often needs a minute or two to build. Inkstone keeps reading the public page until the new version is really there, and only then says **Live**.

## If it did not go live

| It says | What to do |
| --- | --- |
| The page has not changed yet | The site was told, but the page was still the old one after 12 minutes. See whether the site's build went through. |
| The page has not changed yet, and no deploy hook is set | Nobody told the site. If it has to be built anew, turn on **Deploy after publishing** under Settings, Sites. |
| The site reported a failure | The build failed. The reason is in your site's own log. |
| The site answered 404, or another number | The deploy hook is not right. Look at it under Settings, Sites. |
| Invalid or expired token | The repository's access token is no longer good. Give another under Settings, Sites, Repository. |

**Try again** tells the site once more. Your text is safe either way.

## To a Ghost site

See [Ghost](ghost.md).

## To a Hugo or Hexo site

Step by step: [Hugo](hugo.md), [Hexo](hexo.md).

Under **Settings, Sites, Repository or Ghost**, give the address of the site's repository and an access token. GitHub, Gitea and Forgejo will do. The token only has to be able to write to this one repository.

From then on publishing commits a Markdown file there, and unpublishing takes it away. No other file is touched. If somebody has changed the file there, it stays as it is and you are told which one: delete it in the repository and publish again to use the version from here. **Send all posts** adds those that are already out. Fill in **Post address** too, so that Inkstone can see when a post is live.

- Pictures stay with Inkstone or in your bucket, and readers have to be able to reach them there.
- Hexo cannot keep a post out of its lists, so unlisted posts are not sent, and [pages](#pages) only with a **Page address**.

## Change a published post

What you write after publishing stays with you until you press **Update**. Readers keep the version that went out.

## Change the address

A new address in the properties goes out with the next **Update**, and the old one does not have to die. On Inkstone's own pages it leads to the new one. A site of yours is told the former addresses with each post: how to use them is in the guides for [Next.js](nextjs.md#lead-old-addresses-on), [Astro](astro.md#lead-old-addresses-on) and [Hugo](hugo.md#lead-old-addresses-on).

## Follow along

Inkstone's own pages have a feed at `/read/feed.xml`, and a map for search engines at `/read/sitemap.xml`. Unlisted posts are in neither, and pages only in the map.

## Pages

An About or a list of friends is no post. Press **Everyone can read** in the properties, choose **Page**, and it is in no list and no feed, while search engines may still find it. Inkstone's own front page links to it at the top.

If your site has its pages elsewhere than its posts, say where under **Settings, Sites, Other addresses**, in **Page address**, such as `https://example.com/{slug}`. In Hugo and Hexo they then lie among the site's own pages: `content/about.md`, `source/about/index.md`. How to link to them is up to your theme.

## Paid posts

Type `/`, choose **Paywall**, and a line goes in: above it is for everybody, below it for **Paid readers** or **Signed-up readers**. Press the words on the line to change which. Put it at the very top and all of the post is behind it. Delete it, and the post is for everybody again.

In Markdown it is a line of its own, `<!--members-only-->`, the sign Ghost has for it.

Inkstone says where the line is. Signing readers up, taking money and letting them read on is what your site does: a [Ghost site](ghost.md) can already, and one of your own [asks for the rest](api.md#paid-posts).

- Inkstone's own pages, the feed, what agents and search engines get, the description, and repositories for Hugo and Hexo have only what is above the line. A reading aloud goes with the paid part.
- Each language needs the line. A post does not go out while one that has text is without it.
- Pictures and files below the line are not locked away: whoever has the address of one can open it.

## Take a post back

**Unpublish** removes the page. The post stays here as a draft. Copies in search engines and feed readers are out of reach and can stay for a while.

## For fewer eyes

Press **Everyone can read** in the properties and choose **Unlisted**: whoever has the link can read the post, but it is in no list and search engines are asked to leave it out.
