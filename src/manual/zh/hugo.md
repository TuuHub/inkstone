# 发布到 Hugo

从零开始，到文章出现在你自己的 Hugo 网站上。Inkstone 把每篇文章以 Markdown 写进网站的仓库，推送之后怎么构建网站，照旧。

需要 [Hugo](https://gohugo.io/installation/)、Git，还有 GitHub、Gitea 或 Forgejo 上的一个仓库。Inkstone 放在哪都行，但图片存在它那里，读者要访问得到；不想这样，可以把图片放进[存储桶](storage.md)。已经有网站的，直接从[连接仓库](#连接仓库)开始。

## 新建网站

```sh
hugo new site blog
cd blog
git init
git submodule add --depth=1 https://github.com/adityatelange/hugo-PaperMod themes/PaperMod
echo public > .gitignore
```

PaperMod 只是众多[主题](https://themes.gohugo.io/)里的一个。在 `hugo.toml` 里写上网站的地址、名字和主题：

```toml
baseURL = 'https://example.com/'
locale = 'zh-cn'
title = '雨天'
theme = 'PaperMod'
```

## 放到网上

在 GitHub 上建一个空仓库，把网站推上去：

```sh
git add .
git commit -m "A new site"
git remote add origin https://github.com/ada/blog.git
git push -u origin main
```

每次推送以后，网站都要自动构建。用 [GitHub Pages](https://gohugo.io/host-and-deploy/host-on-github-pages/) 的话，Hugo 的官方教程里有现成的配置文件；Cloudflare 和 Netlify 只要选中这个仓库就行。

能打开网站了，再往下做。

## 生成令牌

在 GitHub 打开 [Fine-grained tokens](https://github.com/settings/personal-access-tokens/new)，选 **Only select repositories**，再选网站的仓库，权限里把 **Contents** 设为 **Read and write**，别的都不用。把令牌复制下来。

留意它哪天过期：过期以后文章就发不出去了，要给 Inkstone 换一个新的。

## 连接仓库

在**设置 › 网站**里点**仓库或 Ghost** 旁边的**连接**，填上仓库地址，比如 `https://github.com/ada/blog`，还有令牌。Inkstone 会先试一下，认出这是 Hugo，并找到放文章的文件夹。

在同一个地方填**文章地址**，也就是文章在网站上的位置：

| 网站在 | 文章地址 |
| --- | --- |
| `https://example.com/` | `https://example.com/posts/{slug}/` |
| `https://ada.github.io/blog/` | `https://ada.github.io/blog/posts/{slug}/` |

`posts` 是 `content` 里那个文件夹的名字。有的主题用别的名字，比如 `post`，就写那个。

## 发布

写一篇文章，点**发布**。仓库里会多一次提交，内容是 `content/posts/文章网址.md`。网站随后构建，等网页真的出现以后，Inkstone 显示**已上线**。

第一次提交还会带上一个小文件 `layouts/shortcodes/inkstone.html`。模块要靠它才能显示，不然会被 Hugo 去掉。

## 配合主题

每个主题要的文件开头不一样。点仓库旁边的**修改**，可以改**文件开头**，也可以改**文件路径**。改完点**写入全部文章**，全部重新写一遍。

网站有多种语言的话，`hugo.toml` 里的 `defaultContentLanguage` 要和 Inkstone 设置里的第一种语言一致。

## 旧网址跳转

文章改了网址以后，Hugo 会在旧网址上生成一个跳转页，靠的是**文件开头**里的 `aliases: {former}` 这一行。如果仓库是在有这一行之前连接的，需要自己加上。

## 出了问题

| 看到什么 | 怎么回事 |
| --- | --- |
| 连上以后显示**其他**，不是 **Hugo** | 仓库最外层没有 `hugo.toml`。点**修改**，在**生成工具**里选 Hugo。 |
| 在仓库里被别人改过，没有覆盖 | 原来就有同名的文件，或者在仓库里改过它。先在仓库里删掉，再发布一次。 |
| 页面尚未更新 | 提交有了，但网站没有构建，或者文章地址和实际位置对不上。 |
| 令牌无效或已过期 | 重新生成一个。 |

其他情况见[上线失败](publish.md#上线失败)。
