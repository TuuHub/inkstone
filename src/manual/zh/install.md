# 安装

先选放在哪里。两种方式装出来的 Inkstone 一样，几分钟就能装好。

| | [放在 Cloudflare](#放在-cloudflare) | [用 Docker 放在服务器上](#用-docker-放在服务器上) |
| --- | --- | --- |
| 需要 | Cloudflare 账号，还有 GitHub 或 GitLab 账号 | 一台一直开着的机器，一个域名 |
| 文章存在 | 你的 Cloudflare 账号里 | 那台机器上 |
| 备份 | 手动下载全部内容 | 每天一份，也可以备份到[云盘](backups.md) |

只想先看看，做完[下一步](#先在自己电脑上试试)就够了。

## 先在自己电脑上试试

先打开 [Docker](https://docs.docker.com/get-started/get-docker/)，再运行：

```sh
curl -fsSL https://raw.githubusercontent.com/TuuHub/inkstone/main/install.sh | sh
```

问到网址时直接按回车。最后会打印一条链接，打开就进去了。链接只能用一次，一小时内有效。

它会在当前位置建一个 `inkstone` 文件夹，下面的命令都在那里运行。Windows 上请在 WSL 里运行，或者[手动安装](#手动安装)。

想在手机或家里别的电脑上打开，就在那里的 `.env` 文件里写上这台机器在局域网里的地址，再运行一次 `docker compose up -d`：

```sh
ORIGIN=http://192.168.1.20:4680
LISTEN=4680
```

没有 HTTPS 时，浏览器不支持通行密钥，断网后也打不开，登录请用密码。

`docker compose down` 可以停掉它，写的东西下次还在。

页面打不开时，运行 `docker compose logs inkstone` 可以看到原因。

## 放在 Cloudflare

图片存在 R2 里，要先在账号里[开通一次](https://dash.cloudflare.com/?to=/:account/r2)。即使只用免费额度，Cloudflare 也会要求绑定付款方式。然后：

1. 点[部署到 Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/TuuHub/inkstone/tree/main/cloudflare)。

2. 登录，再连接 GitHub 或 GitLab。Cloudflare 会在那里建一个很小的仓库，用来获取 Inkstone。

3. `LINK_KEY` 自己定一个至少 12 位的密码，并保存好。其他都可以不改，直接部署。

4. 打开得到的网址。第一页会要这个密钥，免得别人抢先占用，同时创建你的账号。第一次部署后，网址可能有一分钟左右会报错。

单个文件最大 100 MB，Business 套餐是 200 MB，这是 Cloudflare 的限制。

### 费用

不花钱。一天里三个人各写四小时，再加上 15,000 次页面访问，大约只用掉 Cloudflare 免费额度的一半。账号里的其他项目也共用这份额度。

万一当天的额度用完了，Inkstone 会暂停到 UTC 零点（北京时间早上 8 点），并在页面上说明；用的是免费套餐，不会产生账单。已经打开的页面里写的内容会先留在浏览器，恢复后自动上传。

只有存文件的 R2 可能收费：超过 10 GB，或者一个月里读取超过一千万次、写入超过约一百万次。免费套餐每天的请求数到不了这个读取次数。存满 10 GB 后，Inkstone 不再接收新文件。愿意付费多存，或者想给账号里的其他项目留些空间，可以设置 [`MEDIA_GB`](server.md#在外面设置)。

### 用自己的域名

请在添加通行密钥之前做，通行密钥只对一个网址有效。在 Cloudflare 后台打开这个 Worker，进入 **Settings**，把域名加为自定义域，再加一个名为 `ORIGIN` 的变量，填完整网址，比如 `https://write.example.com`。

### 让图片走自己的网址

读者很多时才需要。读者每看一张图都算一次请求，这样设置后就不再占用每天的额度。在 Cloudflare 后台的 R2 里打开存储桶，进入 **Settings**，绑定一个自定义域，比如 `media.example.com`。再给 Worker 加一个名为 `MEDIA_URL` 的变量，填 `https://media.example.com`。之后，发布出去的文章会直接从那里读图片、视频和音频。PDF 和 SVG 仍经由 Inkstone。

删掉的文件在那个网址上可能还能打开一阵子，因为 Cloudflare 会在离读者近的地方留副本。

### 用命令行部署

想改 Inkstone 本身，就从源码部署。需要 [Bun](https://bun.sh)：

```sh
git clone https://github.com/TuuHub/inkstone
cd inkstone
bun install
bunx wrangler login
bunx wrangler r2 bucket create inkstone-media
bun run deploy
bunx wrangler secret put LINK_KEY
```

## 用 Docker 放在服务器上

1. 把一个域名指向服务器，比如 `write.example.com`。Inkstone 要用单独的域名，不能放在路径下，比如 `example.com/write`。

2. 在服务器上运行这一行，换成你自己的域名：

   ```sh
   curl -fsSL https://raw.githubusercontent.com/TuuHub/inkstone/main/install.sh | sh -s -- write.example.com
   ```

3. 打开它打印的链接。

HTTPS 由 [Caddy](https://caddyserver.com) 自动配好。没有 Docker 时，它会问你要不要装。以后在同一个位置再运行一次，就是更新。

### 已经有网页服务器

如果 80 或 443 端口已被占用，脚本会告诉你，HTTPS 就交给原来的网页服务器。让它把你的域名转到本机的 4680 端口，并允许 WebSocket 通过。用 Caddy 的话，在 `/etc/caddy/Caddyfile` 里写：

```
write.example.com {
  reverse_proxy 127.0.0.1:4680
}
```

### 手动安装

不用脚本，自己来做同样的事：

```sh
mkdir inkstone && cd inkstone
curl -O https://raw.githubusercontent.com/TuuHub/inkstone/main/compose.yaml
echo 'ORIGIN=https://write.example.com' > .env
echo 'COMPOSE_PROFILES=https' >> .env     # 用 Caddy 配 HTTPS，已有网页服务器就不写
docker compose up -d
docker compose exec inkstone bun build/server/link.js
```

### 放在 Coolify、Dokploy 这类面板上

把 [compose.yaml](https://raw.githubusercontent.com/TuuHub/inkstone/main/compose.yaml) 交给它，端口填 4680，再设两个变量：`ORIGIN` 是带 `https://` 的完整网址，`LINK_KEY` 是自己定的、至少 12 位的密码。第一页会要这个密钥，不需要命令行。

## 第一次打开

只有一页：填写名字、邮箱和密码，也可以用通行密钥代替密码。邮箱只用来登录，不会给你发邮件。网站先叫 Inkstone，可以在**设置 › 网站**里改名。

然后按 `C` 写点什么。还没连接网站时，发布的文章会出现在 Inkstone 自己的 `/read` 上。

## 接下来

把文章接到你的网站：[Next.js](nextjs.md)、[Astro](astro.md)、[Hugo](hugo.md) 或 [Hexo](hexo.md)。[以前的文章](transfer.md)可以导入。也别忘了[备份](backups.md)。
