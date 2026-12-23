# 部署以后

Inkstone 跑起来以后要知道的事。怎么装，见[安装](install.md)。

## 备份

**用 Docker**，所有数据都在 `/data` 卷里：数据库、`media/` 里的文件，还有 `backups/` 里的数据库副本：默认每天一份，保留最近 14 天，可以在**设置 › 数据**里改。硬盘坏了，同一块硬盘上的副本也没用，所以要[添加云盘](backups.md#添加云盘)，或者定期把这个文件夹复制到另一台机器。

在设置里就能[恢复](backups.md#恢复)一份副本。如果 Inkstone 已经无法启动，先停下它，用副本替换 `inkstone.db`，如果旁边有 `inkstone.db-wal` 和 `inkstone.db-shm`，一并删掉，再启动。

**用 Cloudflare**，数据库可以退回到最近 30 天里的任何时刻。

两种方式都可以在**设置 › 数据**里把全部内容下载成文件。数据文件夹里有密钥，所有副本都不要给别人。

## 更新

```sh
docker compose pull
docker compose up -d
```

第一行提示 denied，说明还没有现成的镜像，你用的是 Docker 从源码构建的。这时只运行 `docker compose up -d --build` 就行。

Cloudflare 上是 `git pull`、`bun install`、`bun run deploy`。更新前先备份。

**设置 › 数据**的最下面写着现在的版本，有新版本时也会显示在那里。打开这一页时，服务器会去 GitHub 看一眼[已发布的版本](https://github.com/TuuHub/inkstone/releases)，一天最多一次，不会带上你的任何内容。设置 `UPDATES=off` 就不再查看。想用邮件收到通知，在 GitHub 上依次选 **Watch › Custom › Releases**。

## 换网址

改掉 `.env` 里的 `ORIGIN`，运行 `docker compose up -d`；Cloudflare 上改 `wrangler.jsonc`，再部署一次。图片、头像和文章之间的链接会自动换成新地址。通行密钥只对旧网址有效，要[用链接登录](account.md#登录不了)，再加一个新的。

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
| `UNSPLASH_ACCESS_KEY` | 用[自己的 key](#unsplash-图片) 搜索 Unsplash |
| `UNSPLASH_ADDRESS` | 设为 `off`，不使用 Unsplash 图片 |
| `ASK_URL`、`ASK_KEY`、`ASK_MODEL` | 在写作帮助里回答问题的模型，兼容 OpenAI 聊天接口的服务都行 |
| `SPEECH_INSIDE` | 允许[朗读](speech.md)访问的内网地址，用逗号分隔，比如 `http://kokoro:8880/v1` |
| `UPDATES` | 设为 `off`，不再查看有没有[新版本](#更新) |
| `S3_ENDPOINT`、`S3_BUCKET`、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY` | 一开始就用[存储桶](storage.md)。需要时再加 `S3_REGION`、`S3_PREFIX`、`S3_PUBLIC_URL` |

用 Docker 时，`compose.yaml` 里还没有的变量，要自己加到 `environment` 下面；已经有的，把值写进 `.env` 就行。

如果应用里也连接了存储桶，以应用里的为准。

### Unsplash 图片

不填 key 也能搜。搜索会经过 `inkstone.tuuhub.com`，由它去问 Unsplash；它能看到搜索词、服务器的地址和用了哪张图片。Unsplash 每小时的次数由所有没填 key 的人共用。

填了自己的 key，服务器就直接问 Unsplash。在 [Unsplash](https://unsplash.com/oauth/applications) 建一个应用，把它的 Access Key 设为 `UNSPLASH_ACCESS_KEY`。
