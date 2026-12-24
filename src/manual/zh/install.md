# 安装

先选放在哪里。两种方式装出来的 Inkstone 一样，大约都要一刻钟。

| | 用 Docker，放在服务器上 | 放在 Cloudflare |
| --- | --- | --- |
| 需要 | 一台一直开着的机器，一个域名 | Cloudflare 账号，还有 [Bun](https://bun.sh) |
| 文章存在 | 那台机器上 | 你的 Cloudflare 账号里 |
| 备份 | 每天一份，也可以备份到[云盘](backups.md) | 手动下载全部内容 |

只想先看看，做完[下一步](#先在自己电脑上试试)就够了。

## 先在自己电脑上试试

先打开 [Docker](https://docs.docker.com/get-started/get-docker/)，再运行：

```sh
mkdir inkstone && cd inkstone
curl -O https://raw.githubusercontent.com/TuuHub/inkstone/main/compose.yaml
docker compose up -d
docker compose exec inkstone bun build/server/link.js
```

最后一行会打印一条链接，打开就进去了。链接只能用一次，十分钟内有效，过期了再运行一次。

想在手机或家里别的电脑上打开，就在 `compose.yaml` 旁边建一个 `.env` 文件，写上这台机器在局域网里的地址，再运行一次 `docker compose up -d`：

```sh
ORIGIN=http://192.168.1.20:4680
LISTEN=4680
```

没有 HTTPS 时，浏览器不支持通行密钥，断网后也打不开，登录请用密码。

`docker compose down` 可以停掉它，写的东西下次还在。

页面打不开时，运行 `docker compose logs inkstone` 可以看到原因。

## 用 Docker 放在服务器上

1. 把一个域名指向服务器，比如 `write.example.com`。在服务器上装好 [Docker](https://docs.docker.com/engine/install/) 和 [Caddy](https://caddyserver.com/docs/install)。

2. 下载 Inkstone：

   ```sh
   mkdir inkstone && cd inkstone
   curl -O https://raw.githubusercontent.com/TuuHub/inkstone/main/compose.yaml
   ```

3. 写好以后要打开的网址，带上 `https://`，然后启动。Inkstone 要用单独的域名，不能放在路径下，比如 `example.com/write`：

   ```sh
   echo 'ORIGIN=https://write.example.com' > .env
   docker compose up -d
   ```

4. Inkstone 用 4680 端口，只对本机开放。让 Caddy 把它接到外面，顺便配好 HTTPS。在 `/etc/caddy/Caddyfile` 里写：

   ```
   write.example.com {
     reverse_proxy 127.0.0.1:4680
   }
   ```

   ```sh
   sudo systemctl reload caddy
   ```

   换成别的网页服务器也行，只要允许 WebSocket 通过。

5. 打印登录链接，打开它：

   ```sh
   docker compose exec inkstone bun build/server/link.js
   ```

## 放在 Cloudflare

先在账号里开通一次 R2，电脑上装好 Bun，然后：

```sh
git clone https://github.com/TuuHub/inkstone
cd inkstone
bun install
bunx wrangler login
```

把 `wrangler.jsonc` 里的 `ORIGIN` 改成以后要打开的网址，然后：

```sh
bunx wrangler r2 bucket create inkstone-media
bunx wrangler secret put LINK_KEY      # 自己定，至少 24 个字符
bun run deploy
curl -X POST https://write.example.com/link -H 'Authorization: Bearer <LINK_KEY>'
```

最后一行会返回登录链接。第一次部署后，地址可能有一分钟左右会报错，等一下再运行这一行即可。在地址后面加上 `?minutes=`，可以延长有效时间，最长一天。

单个文件最大 100 MB，Business 套餐是 200 MB，这是 Cloudflare 的限制。

## 第一次打开

只有一页：填写名字、邮箱和密码，也可以用通行密钥代替密码。邮箱只用来登录，不会给你发邮件。网站先叫 Inkstone，可以在**设置 › 网站**里改名。

然后按 `C` 写点什么。还没连接网站时，发布的文章会出现在 Inkstone 自己的 `/read` 上。

## 接下来

把文章接到你的网站：[Next.js](nextjs.md)、[Astro](astro.md)、[Hugo](hugo.md) 或 [Hexo](hexo.md)。[以前的文章](transfer.md)可以导入。也别忘了[备份](backups.md)。
