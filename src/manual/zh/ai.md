# AI

连接一个模型后，Inkstone 可以翻译文章、回答写作上的问题、制作模块和小组件。这些都是可选的。已经在用 [agent](agents.md) 的话，它也能做这些事，不需要设置这一页。

## 连接服务

在**设置 › AI** 里选择服务，填入 API Token，再选一个模型。只有所有者可以操作。点**测试**，马上就知道能不能用。

| 服务 | 在哪里获取 Token |
| --- | --- |
| OpenAI | [OpenAI 平台](https://platform.openai.com/api-keys) |
| Claude | [Claude 平台](https://platform.claude.com/settings/keys) |
| Gemini | [Google AI Studio](https://aistudio.google.com/apikey)。使用免费额度时，Google 可能会用你发送的内容改进产品。 |
| DeepSeek | [DeepSeek 平台](https://platform.deepseek.com/api_keys) |
| OpenRouter | [OpenRouter](https://openrouter.ai/settings/keys)，一个 Token 能用多家的模型 |
| 自定义 | 任何兼容 OpenAI `/chat/completions` 接口的服务。填写 Base URL，比如 `https://example.com/v1`，以及模型名称。Token 选填。 |

模型列表里新的排在前面。列表里没有的，直接输入它在服务商那里的名称。费用由服务商向你收取。

要用内网里的模型，比如 Ollama，先在服务器上用 [`ASK_INSIDE`](server.md#在外面设置) 允许它的地址，再选**自定义**，填入 `http://ollama:11434/v1` 这样的地址。

## 能做什么

- **翻译**：译文还空着时，按 `/`，选**让 AI 翻译**。之后怎么更新，见[另一种语言](write.md#另一种语言)。
- **回答问题**：在[写作帮助](write.md)的搜索框里直接提问。
- **制作模块和小组件**：在[设置 › 模块](blocks.md)里说明想要什么，或者按 `/` 选**小组件**。

做这些事时，相关的内容会发给所选的服务。除此之外，只有点**测试**时会发出一句测试用的话。

## Token 的保存

Token 只保存在服务器上，保存后不再显示，不会发送到其他浏览器或 Agent，也不会写进备份。从备份恢复后需要重新填写。在自己的机器上，它会先加密再保存，由数据文件夹里的 `lock.key` 解开；在 Cloudflare 上，它原样存在你的 Worker 的数据库里。把 Base URL 换成另一个域名时，自定义服务的 Token 会被删除。

也可以[在服务器上设置](server.md#在外面设置)。这一页里设好的优先。
