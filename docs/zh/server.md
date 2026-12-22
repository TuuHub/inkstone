# 部署以后

Inkstone 跑起来以后要知道的事。怎么装，见[安装](install.md)。

## 备份

**用 Docker**，所有数据都在 `/data` 卷里：数据库、`media/` 里的文件，还有 `backups/` 里最近 14 天每天一份的数据库副本。要定期把这个文件夹复制到另一台机器，硬盘坏了，同一块硬盘上的副本也没用。

要用某一天的副本恢复，先停下 Inkstone，用副本替换 `inkstone.db`，如果旁边有 `inkstone.db-wal` 和 `inkstone.db-shm`，一并删掉，再启动。

**用 Cloudflare**，数据库可以退回到最近 30 天里的任何时刻。

两种方式都可以在**设置 › 导入和导出**里把全部内容下载成文件。数据文件夹里有密钥，所有副本都不要给别人。

## 更新

```sh
git pull
docker compose up -d --build
```

Cloudflare 上是 `git pull`、`bun install`、`bun run deploy`。更新前先备份。

## 换网址

改掉 `ORIGIN`，重新启动。文章里的图片会自动换成新地址。通行密钥只对旧网址有效，要[用链接登录](account.md#登录不了)，再加一个新的。

## 在外面设置

这些都是可选的。Cloudflare 上写成变量和密钥。

| 变量 | 用途 |
| --- | --- |
| `UNSPLASH_ACCESS_KEY` | 搜索 Unsplash 的图片 |
| `ASK_URL`、`ASK_KEY`、`ASK_MODEL` | 在写作帮助里回答问题的模型，兼容 OpenAI 聊天接口的服务都行 |
| `S3_ENDPOINT`、`S3_BUCKET`、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY` | 一开始就用[存储桶](storage.md)。需要时再加 `S3_REGION`、`S3_PREFIX`、`S3_PUBLIC_URL` |

用 Docker 时，`compose.yaml` 里还没有的变量，要自己加到 `environment` 下面。

如果应用里也连接了存储桶，以应用里的为准。
