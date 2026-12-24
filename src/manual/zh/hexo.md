# 发布到 Hexo

从零开始，到文章出现在你自己的 Hexo 网站上。Inkstone 把每篇文章以 Markdown 写进网站的仓库，推送之后怎么构建网站，照旧。

需要 [Node.js](https://nodejs.org/)、Git，还有 GitHub、Gitea 或 Forgejo 上的一个仓库。Inkstone 放在哪都行，但图片存在它那里，读者要访问得到；不想这样，可以把图片放进[存储桶](storage.md)。已经有网站的，直接从[文章的网址](#文章的网址)开始。

## 新建网站

```sh
npx hexo-cli init blog
cd blog
rm source/_posts/hello-world.md
```

## 文章的网址

Hexo 默认把日期写进文章的网址，新网站最好去掉。在 `_config.yml` 里改这两行：

```yaml
url: https://example.com
permalink: :title/
```

如果网站早就有读者，就不要改 `permalink`，免得每篇文章的网址都变。在同一个文件里设好 `timezone`，比如 `timezone: Asia/Shanghai`，日期按它来算。

## 放到网上

在 GitHub 上建一个空仓库，把网站推上去：

```sh
git init
git add .
git commit -m "A new site"
git branch -M main
git remote add origin https://github.com/ada/blog.git
git push -u origin main
```

每次推送以后，网站都要自动构建。用 [GitHub Pages](https://hexo.io/zh-cn/docs/github-pages) 的话，Hexo 的官方教程里有现成的配置文件；Cloudflare 和 Netlify 只要选中这个仓库就行。

能打开网站了，再往下做。

## 生成令牌

在 GitHub 打开 [Fine-grained tokens](https://github.com/settings/personal-access-tokens/new)，选 **Only select repositories**，再选网站的仓库，权限里把 **Contents** 设为 **Read and write**，别的都不用。把令牌复制下来。

留意它哪天过期：过期以后文章就发不出去了，要给 Inkstone 换一个新的。

## 连接仓库

在**设置 › 网站**里点**仓库或 Ghost** 旁边的**连接**，填上仓库地址，比如 `https://github.com/ada/blog`，还有令牌。Inkstone 会先试一下，认出这是 Hexo。

在同一个地方填**文章地址**，也就是文章在网站上的位置：

| 网站在 | 文章地址 |
| --- | --- |
| `https://example.com/` | `https://example.com/{slug}/` |
| `https://ada.github.io/blog/` | `https://ada.github.io/blog/{slug}/` |
| `https://example.com/`，网址带日期 | `https://example.com/{year}/{month}/{day}/{slug}/` |

网址带日期时会多出一行**时区**，要和 `_config.yml` 里的 `timezone` 一致。

## 发布

写一篇文章，点**发布**。仓库里会多一次提交，内容是 `source/_posts/文章网址.md`。网站随后构建，等网页真的出现以后，Inkstone 显示**已上线**。

## 配合主题

每个主题要的文件开头不一样。点仓库旁边的**修改**，可以改**文件开头**，也可以改**文件路径**。改完点**写入全部文章**，全部重新写一遍。

`disableNunjucks: true` 这一行要留着。没有它，Hexo 会把文章里 `{{ name }}` 这样的文字当成代码执行，构建可能失败。

## 出了问题

| 看到什么 | 怎么回事 |
| --- | --- |
| 页面尚未更新，可是文章明明在 | 文章地址和实际位置对不上：和 `permalink` 比一比，再看**时区**和 `timezone` 是否一致。 |
| 此网站无法在列表中隐藏文章 | Hexo 没有不公开的文章，所以 Inkstone 不会写入。 |
| 在仓库里被别人改过，没有覆盖 | 原来就有同名的文件，或者在仓库里改过它。先在仓库里删掉，再发布一次。 |
| 令牌无效或已过期 | 重新生成一个。 |

其他情况见[上线失败](publish.md#上线失败)。
