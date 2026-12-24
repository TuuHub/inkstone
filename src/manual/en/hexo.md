# Publish to Hexo

From nothing to a post on your own Hexo site. Inkstone writes each post into the site's repository as Markdown, and whatever builds the site on a push does the rest.

You need [Node.js](https://nodejs.org/), Git, and a repository at GitHub, Gitea or Forgejo. The Inkstone can be anywhere, but your readers have to reach it for the pictures, unless those are in [a bucket](storage.md). A site you already have can begin at [the address of a post](#the-address-of-a-post).

## Make a site

```sh
npx hexo-cli init blog
cd blog
rm source/_posts/hello-world.md
```

## The address of a post

Hexo puts the date into the address of a post. A new site is better off without it. In `_config.yml`, change these two lines:

```yaml
url: https://example.com
permalink: :title/
```

On a site that readers already know, leave `permalink` as it is, so that no address changes. Set `timezone` in the same file, such as `timezone: Asia/Shanghai`: the date depends on it.

## Put it online

Make an empty repository at GitHub and push the site there:

```sh
git init
git add .
git commit -m "A new site"
git branch -M main
git remote add origin https://github.com/ada/blog.git
git push -u origin main
```

The site has to be built whenever something is pushed. Hexo's own guide to [GitHub Pages](https://hexo.io/docs/github-pages) has the file for that; Cloudflare and Netlify do it once you point them at the repository.

Go on when you can open the site.

## Make a token

At GitHub, open [Fine-grained tokens](https://github.com/settings/personal-access-tokens/new). Choose **Only select repositories** and the one of the site, and under permissions set **Contents** to **Read and write**. Nothing else is needed. Copy the token.

Mind the day it expires: from then on posts no longer go out, until you give Inkstone a new one.

## Connect the repository

Under **Settings, Sites**, press **Connect** beside **Repository** and put in its address, `https://github.com/ada/blog`, and the token. Inkstone tries both and sees that it is Hexo.

In the same place, set **Post address** to where the site shows a post:

| The site is at | Post address |
| --- | --- |
| `https://example.com/` | `https://example.com/{slug}/` |
| `https://ada.github.io/blog/` | `https://ada.github.io/blog/{slug}/` |
| `https://example.com/`, with the date | `https://example.com/{year}/{month}/{day}/{slug}/` |

With the date, a row **Time zone** appears. It has to be the `timezone` of `_config.yml`.

## Publish

Write a post and press **Publish**. The repository gets a commit with `source/_posts/your-post.md`, the site is built, and when the page is really there, Inkstone says **Live**.

## Fit it to the theme

Themes ask for different lines at the top of a file. Press **Change** beside the repository to edit them under **Lines on top**, and where the files go under **File**. Then **Send all posts** writes everything again.

Leave the line `disableNunjucks: true`. Without it Hexo tries to carry out text such as `{{ name }}` in your posts, and the build may fail.

## When something is wrong

| You see | What it is |
| --- | --- |
| The page has not changed yet, but the post is there | The post address is not where the post is: compare it with `permalink`, and **Time zone** with `timezone`. |
| This site cannot keep a post out of its lists | Hexo has no unlisted posts, so Inkstone does not send them. |
| Somebody else wrote … | A file of that name was there before, or was changed there. Delete it in the repository, and publish again. |
| The repository does not know this key | The token has expired. Make a new one. |

More under [If it did not go live](publish.md#if-it-did-not-go-live).
