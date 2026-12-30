# 部署以后

Inkstone 跑起来以后要知道的事。怎么装，见[安装](install.md)。

## 备份

**用 Docker**，所有数据都在 `/data` 卷里：数据库、`media/` 里的文件，还有 `backups/` 里的数据库副本：默认每天一份，保留最近 14 天，可以在**设置 › 数据**里改。硬盘坏了，同一块硬盘上的副本也没用，所以要[添加云盘](backups.md#添加云盘)，或者定期把这个文件夹复制到另一台机器。

在设置里就能[恢复](backups.md#恢复)一份副本。如果 Inkstone 已经无法启动，先停下它，用副本替换 `inkstone.db`，如果旁边有 `inkstone.db-wal` 和 `inkstone.db-shm`，一并删掉，再启动。

**用 Cloudflare**，不会自动备份。不过在新版本改动内容库之前，会记下当时的时间点，30 天内可以[退回去](#退回上一个版本)。这不能代替备份，请定期把全部内容下载下来。

两种方式都可以在**设置 › 数据**里把全部内容下载成文件。数据文件夹里有密钥，所有副本都不要给别人。

## 更新

```sh
docker compose pull
docker compose up -d
```

第一行提示 denied，说明还没有现成的镜像，你用的是 Docker 从源码构建的。这时只运行 `docker compose up -d --build` 就行。

拿到的是最新的 1.x。2.0 不会自己来，要在 `.env` 里写上 `INKSTONE_VERSION=2` 才会换。

新版本动数据库之前，会先按原样复制一份到 `backups/`，名字像 `2027-01-12-081500-from-1.2.0.db`，保留最近三份。磁盘放不下时，Inkstone 不会启动，原因写在 `docker compose logs inkstone` 里。

当初用脚本装的，在同一个位置再运行一次脚本就行。

Cloudflare 上，更新前先在**设置 › 数据**里把全部内容下载下来。然后在后台打开这个 Worker，把上一次构建重新运行一遍，就会换成最新的 1.x。从源码部署的，用 `git pull`、`bun install`、`bun run deploy`。

**设置 › 数据**的最下面写着现在的版本，有新版本时也会显示在那里。打开这一页时，服务器会去 GitHub 看一眼[已发布的版本](https://github.com/TuuHub/inkstone/releases)，一小时最多一次，不会带上你的任何内容。如果现在用的是测试版（比如 `1.0.0-beta.4`），有新的测试版也会告诉你。在 Cloudflare 上，只会告诉你重新构建真能装上的版本：`INKSTONE_VERSION` 是默认的 `1` 时，不会提 2.0。设置 `UPDATES=off` 就不再查看。想用邮件收到通知，在 GitHub 上依次选 **Watch › Custom › Releases**。

### 在设置里更新

有新版本时，所有者在**设置 › 数据**里点**如何更新**，就能复制镜像名、版本号或发布标签。点**配置更新**可打开本页。接好更新服务后，按钮会变成**更新**，点一下再确认就会开始。仅查看版本不会触发更新。

**Docker**：在 `.env` 里加上这两行，然后运行 `docker compose up -d`。

```sh
COMPOSE_PROFILES=update
UPDATE_HOOK=/data/update
```

已经在用 `https` 的，第一行写成 `COMPOSE_PROFILES=https,update`。`compose.yaml` 里没有 `update` 服务的，先下载[最新的 compose.yaml](https://raw.githubusercontent.com/TuuHub/inkstone/main/compose.yaml)。

更新由一个单独的容器完成，新版本无法启动时会恢复原来的版本。这个容器可以控制本机的 Docker，因此不能访问网络，也只接受版本号。如果 `INKSTONE_VERSION` 固定了某个版本，会一并改成新版本号。

**Cloudflare**：在后台打开这个 Worker，到 **Settings › Builds › Deploy Hooks** 新建一个，再把它的地址添加为 Worker 的 secret，命名为 `UPDATE_HOOK`。如果用 `INKSTONE_VERSION` 固定了某个版本，按钮不会出现，因为重新构建拿到的还是那个版本。这里没有自动备份，更新前请先导出全部文章。

**Coolify**：`UPDATE_HOOK` 填这个服务的 deploy webhook，`UPDATE_TOKEN` 填有部署权限的 API token。

在 Dokploy 上，如果部署地址接受 POST 请求并会拉取新镜像，就把它填入 `UPDATE_HOOK`。如果面板固定了镜像版本，先粘贴新镜像名再重新部署。直接重新部署旧标签仍会得到旧版本。部署令牌只放在服务器上。

从源码运行的，先执行 `git fetch --tags origin`，切换到复制的发布标签，运行 `bun install --frozen-lockfile` 和 `bun run build`，再重启服务。从源码部署到 Cloudflare 的，安装依赖后运行 `bun run deploy`。也可以用部署钩子触发这些步骤。

**其他平台**：`UPDATE_HOOK` 填一个地址，收到 POST 请求后开始更新。也可以填一个文件路径：Inkstone 会把新版本号写进去，你的脚本完成后执行 `touch <路径>.done`。

### 出问题时

版本下面的**日志**可以复制这个浏览器最近发生的事：打开过哪些页面、怎么打开的、删除了什么、报了什么错。每行标有级别：`INFO` 是操作，`WARN` 是服务器没有接受的请求和断开的连接，`ERROR` 是出错的地方。里面有文章的 ID，没有标题和正文。在你复制或发送之前，它只留在浏览器里。

### 退回上一个版本

用 Docker 的话，在 `.env` 里写上原来的版本，例如 `INKSTONE_VERSION=1.2.0`，再运行 `docker compose up -d`。通常这样就够了，写过的内容都在。想继续用最新版，删掉这一行。在 Cloudflare 上，它是构建变量，设好后重新运行上一次构建。

如果新版在库里放了旧版会弄坏的东西，旧版就不会启动，`docker compose logs inkstone` 里会说明。这时退回更新前的那份副本：

```sh
docker compose stop
docker compose run --rm inkstone bun build/server/back.js
docker compose up -d
```

更新之后写的内容不在里面，它们留在 `backups/before.db`，新版还能打开。最早只能退回到 1.0.0。

在 Cloudflare 上，如果旧版页面说打不开内容库，或者更新弄坏了东西，可以把数据库退回到更新之前。先部署你想用的版本，否则正在运行的版本马上又会改动内容库。然后用你的 `LINK_KEY` 和网址查看记下了哪些时间点：

```sh
curl -X POST -H "Authorization: Bearer 你的LINK_KEY" https://write.example.com/back
```

再退回到其中一个：

```sh
curl -X POST -H "Authorization: Bearer 你的LINK_KEY" "https://write.example.com/back?to=书签"
```

回应里会写明怎样撤销，请保存那一行，别处查不到。要知道：

- 那个时间点之后写的内容会从内容库里消失。撤销可以找回来，30 天内有效。
- 整个数据库一起退回，之后移除的成员、收回的密钥会重新生效，请到**设置**里检查。
- 存储桶里的图片和文件不会退回，之后删掉的仍然是删掉的。
- 之后本该发出的文章可能会再发一次。
- 只在 30 天内有效，只记最近五次更新，并且只对带这个功能的版本所做的更新有效。更早的版本做不到。

## 反馈问题

点侧栏底部的问号，选**反馈问题**，写下发生了什么，点**发送**。不需要 GitHub 账号，公开时不带你的名字，其中的邮箱、IP 地址、电话号码、密钥和外部链接会在公开前自动隐去。在你的网址后面加上 `/report`，也会直接打开它。它会在一小时内公开在 [GitHub 的 Issues](https://github.com/TuuHub/inkstone/issues) 里。

下面几项点一下就能加上或去掉，方框里是会发出的全部内容：

- **设备**：浏览器、系统、窗口大小、是否触屏、界面语言。
- **部署**：Docker 还是 Cloudflare、系统、Bun 的版本、是否 HTTPS、文件存在哪一类地方，没有地址和名称。只有所有者有这一项，发送后同样会公开。
- **日志**：默认不带，页面加载失败时默认带上。

页面加载失败时，那里也有同样的按钮。

想收到回复，点**去 GitHub 提交**，用自己的账号发，那里不会自动隐去，提交前请看一遍。安全问题请[私下报告](https://github.com/TuuHub/inkstone/security/advisories/new)。

除此之外，Inkstone 不会自动发送任何错误报告。设置 `REPORTS=off` 后，这里只打开 GitHub 的表单。

## 换网址

改掉 `.env` 里的 `ORIGIN`，运行 `docker compose up -d`；Cloudflare 上[改变量](install.md#用自己的域名)。图片、头像和文章之间的链接会自动换成新地址。通行密钥只对旧网址有效，要[用链接登录](account.md#登录不了)，再加一个新的。

## 换服务器

有云盘的话，[从云盘恢复](backups.md#换一台服务器)。没有的话，把整个文件夹带过去。在旧服务器上：

```sh
docker compose stop
docker compose cp inkstone:/data inkstone-data
```

把 `inkstone-data`、`compose.yaml` 和 `.env` 放到新服务器的同一个文件夹里，在那里运行：

```sh
docker compose create
docker compose cp inkstone-data/. inkstone:/data
docker compose run --rm --user root inkstone chown -R bun:bun /data
docker compose up -d
```

第三行让 Inkstone 能写入复制过来的文件。大家照原来的方式登录。旧服务器不要再开，新服务器正常后删掉 `inkstone-data`。

## 在外面设置

这些都是可选的。Cloudflare 上写成变量和密钥。

| 变量 | 用途 |
| --- | --- |
| `UNSPLASH_ACCESS_KEY` | 搜索 [Unsplash 的图片](#unsplash-图片) |
| `ASK_URL`、`ASK_KEY`、`ASK_MODEL` | 在这里设置 [AI 模型](ai.md)：兼容 OpenAI 的聊天接口的完整地址（比如 `https://example.com/v1/chat/completions`）、密钥和模型 |
| `ASK_INSIDE` | 允许 [AI](ai.md) 访问的内网地址，用逗号分隔，比如 `http://ollama:11434` |
| `SPEECH_INSIDE` | 允许[朗读](speech.md)访问的内网地址，用逗号分隔，比如 `http://kokoro:8880/v1` |
| `UPDATES` | 设为 `off`，不再查看有没有[新版本](#更新) |
| `REPORTS` | 设为 `off`，[反馈问题](#反馈问题)时只打开 GitHub 的表单 |
| `UPDATE_HOOK`、`UPDATE_TOKEN` | [更新按钮](#在设置里更新)调用的地址（token 可选），或者文件路径 |
| `MEDIA_GB` | 只用于 Cloudflare：最多存多少 GB 文件，默认 10，这个范围内[不收费](install.md#费用)。设为 `off` 则不限 |
| `MEDIA_URL` | 只用于 Cloudflare：[存储桶自己的网址](install.md#让图片走自己的网址)，比如 `https://media.example.com` |
| `S3_ENDPOINT`、`S3_BUCKET`、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY` | 一开始就用[存储桶](storage.md)。需要时再加 `S3_REGION`、`S3_PREFIX`、`S3_PUBLIC_URL` |

用 Docker 时，`compose.yaml` 里还没有的变量，要自己加到 `environment` 下面；已经有的，把值写进 `.env` 就行。

如果应用里也连接了存储桶或 AI 服务，以应用里的为准。

### Unsplash 图片

安装后就能搜索 Unsplash 图片。所有使用内置密钥的实例共享额度。想要独立额度，可以申请自己的密钥。删除应用里填写的密钥后，会优先使用服务器配置的密钥，未配置时恢复共享密钥。

申请免费的 Access Key 只需三步。

1. 在 [Unsplash](https://unsplash.com/oauth/applications) 新建一个应用。
2. 复制它的 **Access Key**，用不到 Secret Key。
3. 粘贴到**设置 › 数据**的 **Access Key**，只有所有者可以操作。

新密钥每小时能搜 50 次，在 Unsplash 申请 **Apply for Production** 之后是 1000 次。

密钥加密后才保存，不再显示，也不会写进备份。打开它要用数据文件夹里的 `lock.key`，不要把这个文件给别人。也可以设置服务器变量 `UNSPLASH_ACCESS_KEY`。在 Cloudflare 上请使用 Worker Secret。应用里填了密钥，就以应用里的为准。如果托管平台提供的是 Base64 编码的密钥，可以改用 `UNSPLASH_ACCESS_KEY_BASE64`。只有 `UNSPLASH_ACCESS_KEY` 为空时才会读取它。两种格式的密钥都要保密。
