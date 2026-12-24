# Publish to Hugo

From nothing to a post on your own Hugo site. Inkstone writes each post into the site's repository as Markdown, and whatever builds the site on a push does the rest.

You need [Hugo](https://gohugo.io/installation/), Git, and a repository at GitHub, Gitea or Forgejo. The Inkstone can be anywhere, but your readers have to reach it for the pictures, unless those are in [a bucket](storage.md). A site you already have can begin at [the connection](#connect-the-repository).

## Make a site

```sh
hugo new site blog
cd blog
git init
git submodule add --depth=1 https://github.com/adityatelange/hugo-PaperMod themes/PaperMod
echo public > .gitignore
```

PaperMod is only one of many [themes](https://themes.gohugo.io/). In `hugo.toml`, set the address the site will have, its name and the theme:

```toml
baseURL = 'https://example.com/'
locale = 'en-us'
title = 'Rainy Days'
theme = 'PaperMod'
```

## Put it online

Make an empty repository at GitHub and push the site there:

```sh
git add .
git commit -m "A new site"
git remote add origin https://github.com/ada/blog.git
git push -u origin main
```

The site has to be built whenever something is pushed. Hugo's own guide to [GitHub Pages](https://gohugo.io/host-and-deploy/host-on-github-pages/) has the file for that; Cloudflare and Netlify do it once you point them at the repository.

Go on when you can open the site.

## Make a token

At GitHub, open [Fine-grained tokens](https://github.com/settings/personal-access-tokens/new). Choose **Only select repositories** and the one of the site, and under permissions set **Contents** to **Read and write**. Nothing else is needed. Copy the token.

Mind the day it expires: from then on posts no longer go out, until you give Inkstone a new one.

## Connect the repository

Under **Settings, Sites**, press **Connect** beside **Repository** and put in its address, `https://github.com/ada/blog`, and the token. Inkstone tries both, sees that it is Hugo, and finds the folder with the posts.

In the same place, set **Post address** to where the site shows a post:

| The site is at | Post address |
| --- | --- |
| `https://example.com/` | `https://example.com/posts/{slug}/` |
| `https://ada.github.io/blog/` | `https://ada.github.io/blog/posts/{slug}/` |

`posts` is the name of the folder in `content`. Where a theme uses another, such as `post`, it is that one.

## Publish

Write a post and press **Publish**. The repository gets a commit with `content/posts/your-post.md`, the site is built, and when the page is really there, Inkstone says **Live**.

The first commit also brings a small file, `layouts/shortcodes/inkstone.html`. It lets blocks through, which Hugo would leave out otherwise.

## Fit it to the theme

Themes ask for different lines at the top of a file. Press **Change** beside the repository to edit them under **Lines on top**, and where the files go under **File**. Then **Send all posts** writes everything again.

If the site has more than one language, `defaultContentLanguage` in `hugo.toml` has to be the first language in Inkstone's settings.

## Lead old addresses on

When the address of a post changes, Hugo makes a page at the old one that leads to the new. The line `aliases: {former}` under **Lines on top** does that. A repository connected before this line existed does not have it: add it there.

## When something is wrong

| You see | What it is |
| --- | --- |
| Connected as **Another** instead of **Hugo** | There is no `hugo.toml` at the top of the repository. Choose it under **Change, Built with**. |
| Somebody else wrote … | A file of that name was there before, or was changed there. Delete it in the repository, and publish again. |
| The page has not changed yet | The commit is there, but the site was not built, or the post address is not where the post is. |
| The repository does not know this key | The token has expired. Make a new one. |

More under [If it did not go live](publish.md#if-it-did-not-go-live).
