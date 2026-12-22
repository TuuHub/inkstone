# 登录

## 通行密钥

通行密钥让你用指纹、面容或设备密码登录。每台设备上各加一个。如果设备之间已经通过 iCloud 钥匙串或密码管理器同步，加一个就够了。

通行密钥只对一个网址有效。Inkstone 换了网址以后，用链接登录，再加一个新的。

## 登录其他设备

**登录其他设备**会给出一个二维码，也可以复制链接。它只能用一次，10 分钟内有效。谁打开它，谁就以你的身份登录，所以不要转发。

列表里是登录过的设备。不认识的、不再用的，点退出。90 天没用过的设备会自动退出。

## 登录不了

能在服务器上运行命令的人，可以生成一条登录链接：

```sh
docker compose exec inkstone bun build/server/link.js
```

如果部署在 Cloudflare，用部署时自己定的 `LINK_KEY` 来取：

```sh
curl -X POST https://write.example.com/link -H 'Authorization: Bearer <LINK_KEY>'
```

在要用的浏览器里打开链接，再添加通行密钥。
