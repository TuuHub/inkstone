# 连接 agent

把这个地址给它：`https://write.example.com/mcp`

- **Claude** 和 **ChatGPT**：添加为自定义连接器。
- **Claude Code**：运行 `claude mcp add --transport http inkstone https://write.example.com/mcp`，再用 `/mcp` 登录。
- **其他**支持 MCP over HTTP 的 agent，接法一样。

这时会打开你自己的一个页面，写明是谁想连接、连接后回到哪里，由你决定它能做什么。以后想改或者断开，在**设置 › 成员和 Agent** 里。

有的客户端打不开浏览器，就改用密钥：在同一页点**访问密钥**旁边的**新建**。密钥放在 `Authorization` 请求头里，作为 Bearer 令牌，只显示一次。

## 它能做什么

每个 agent 都能看文章和旁边的批注，其余的由你逐项决定：

| 哪一行 | 包括什么 |
| --- | --- |
| 编辑文章 | 改正文和各项信息，新建文章。选**仅建议**时，它只能写批注、提修改建议，你采纳了正文才会变。 |
| 发布 | 发布和撤回文章，分享笔记。 |
| 删除 | 文章、笔记、标签、空间、模块和批注。文章和笔记会进回收站，只有人能清空它。 |
| 更改设置 | 空间、网站、模块、存储、备份和其他所有设置。 |
| 空间 | 它能看到哪些空间，其余的连名字都不知道。 |

**允许**是直接做，**不允许**是不能做。**询问**是它可以提出来，你同意了才会做。新连接的 agent 发布前会先询问。

## 它来询问时

请求列在**待处理**的最上面，写明要做什么、给了哪些内容。点**允许**马上就做，点**拒绝**就不做，agent 再试时会知道结果。每次回答只管这一个请求，做的也只是你看到的内容。

想发布哪一篇，就写在那一篇上，你可以先看再决定。

## 它怎么工作

Agent 用 Markdown 写作，Markdown 没有的内容用 `:::gallery`、`:::callout`、`:::widget` 这类写法。它的修改直接进入打开着的文章，没碰过的部分原样不动。你在它工作时写的也会留下，就算它把整篇送回来也一样。两边改了同一段时，以你的为准，它想写的放在旁边，作为一条建议。

有全部权限的 agent 还能生成[朗读](speech.md)，费用由语音服务向你收取。可编辑的 agent 能准备一篇文章怎么读。它们都看不到 API Token，也不能更换语音服务。

## 用脚本调用

Agent 用的是 `find`、`write`、`publish` 等几个工具。同样的事脚本也都能做，每个操作有自己的地址，用访问密钥直接调用：

```sh
curl 'https://write.example.com/v1/list_posts?status=draft' \
  -H "Authorization: Bearer $KEY"

curl https://write.example.com/v1/create_post \
  -H "Authorization: Bearer $KEY" \
  -d '{ "title": "雨天笔记", "markdown": "下了一整天的雨。" }'
```

- `GET /v1` 返回这把密钥属于谁、能做什么。`GET /v1/openapi.json` 列出全部操作和参数，可以导入 API 客户端，也可以用来生成代码。
- 只读的操作用 `GET`，其余都用 `POST` 加 JSON。
- 需要你同意的操作返回 `202`，请求出现在**待处理**里。过后再发同一个请求，就能知道结果。
- 出错时会说明原因：`{ "error": "missing", "message": "There is no such version." }`。
- 可能重发的请求（比如断网之后），加上 `Idempotency-Key` 请求头，内容自己定。一天之内，同一个值只会执行一次。

每个脚本单独用一把密钥，只给它需要的权限和空间。

## 问它问题

页边的批注可以交给一个 agent，也可以谁都不给。批注下面会显示它收到了、在看，还是没在听。想让它听着，用平常的话告诉它就行，比如“留意我在 Inkstone 里的批注，来一条答一条”。它会用下面的一种办法：

- 订阅 [MCP Events](https://modelcontextprotocol.io/extensions/events/overview) 的 `comment.created` 事件，有批注就开始新的一轮。轮询、流和 webhook 都支持。哪些客户端能用还在变，Claude Code 要 2.1.345 以上，设好 `CLAUDE_CODE_EXPERIMENTAL_MCP_EVENTS=1`，并且用 `claude mcp add` 添加服务器。用 webhook 的话，你的服务器要能访问外网。
- 一直等到有批注为止。所有客户端都能用，但只在它这一轮里有效。

没人听的时候写下的批注会留着，下次让它看看有没有给它的批注就行。
