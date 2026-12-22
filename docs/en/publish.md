# Publishing

Press **Publish** at the top right, or `⌘⇧P`. Until then nobody else can read the post.

## Before it goes out

Inkstone looks the post over and lists what it finds. Press an entry to go to the place.

- Some things stop a post: no title, no address, a file that is still uploading, a block that is not filled in.
- Others are only worth a look: a picture without alt text, a title too long for search results.

`⌘⇧E` shows the post as readers will see it.

## The picture where it is shared

The **share card** in the properties shows what a link to the post looks like in a chat or on social media. The post's cover is used. Without one, a picture with its title is drawn by the service in the row **Share images** under **Settings, Connection**.

That service is sent the title, description, author, first tag and date, and the name, logo and accent colour of your site, also of a draft while you look at its share card. Empty the row to turn it off.

## Until it is live

Your site often needs a minute or two to build. Inkstone keeps reading the public page until the new version is really there, and only then says **Live**.

## If it did not go live

| It says | What to do |
| --- | --- |
| The page has not changed yet | The site was told, but the page was still the old one after 12 minutes. See whether the site's build went through. |
| The site reported a failure | The build failed. The reason is in your site's own log. |
| The site answered 404, or another number | The deploy hook is not right. Look at it under Settings, Connection. |
| The repository does not know this key | The repository's access token is no longer good. Give another under Settings, Connection, Repository. |

**Try again** tells the site once more. Your text is safe either way.

## To a Hugo or Hexo site

Step by step: [Hugo](hugo.md), [Hexo](hexo.md).

Under **Settings, Connection, Repository**, give the address of the site's repository and an access token. GitHub, Gitea and Forgejo will do. The token only has to be able to write to this one repository.

From then on publishing commits a Markdown file there, and unpublishing takes it away. No other file is touched. If somebody has changed the file there, it stays as it is and you are told which one: delete it in the repository and publish again to use the version from here. **Send all posts** adds those that are already out. Fill in **Post address** too, so that Inkstone can see when a post is live.

- Pictures stay with Inkstone or in your bucket, and readers have to be able to reach them there.
- Hexo cannot keep a post out of its lists, so unlisted posts are not sent.

## Change a published post

What you write after publishing stays with you until you press **Update**. Readers keep the version that went out.

## Take a post back

**Unpublish** removes the page. The post stays here as a draft. Copies in search engines and feed readers are out of reach and can stay for a while.

## For fewer eyes

**Unlisted**, in the properties under Visibility: whoever has the link can read the post, but it is in no list and search engines are asked to leave it out.
