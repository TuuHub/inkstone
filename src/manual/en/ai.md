# AI

Connect a model, and Inkstone can translate your posts, answer questions about writing, and make blocks and widgets. All of it is optional. An [agent](agents.md) you already work with can do the same, and needs nothing on this page.

## Connect a service

Under **Settings, AI**, pick a service, enter its API token and choose a model. Only the owner can. **Test** says at once whether it works.

| Service | Where the token is from |
| --- | --- |
| OpenAI | [OpenAI platform](https://platform.openai.com/api-keys) |
| Claude | [Claude platform](https://platform.claude.com/settings/keys) |
| Gemini | [Google AI Studio](https://aistudio.google.com/apikey). In the free tier Google may use what you send to improve its products. |
| DeepSeek | [DeepSeek platform](https://platform.deepseek.com/api_keys) |
| OpenRouter | [OpenRouter](https://openrouter.ai/settings/keys), one token for the models of many makers |
| Custom | Any service with an OpenAI-style `/chat/completions`. Enter its Base URL, such as `https://example.com/v1`, and the name of the model. The token is optional. |

The list of models has the newest first. If yours is not in it, type its name as the service writes it. The service charges you for what is used.

For a model on your own network, such as Ollama, first allow its address on the server with [`ASK_INSIDE`](server.md#settings-from-outside). Then choose **Custom** and enter, for example, `http://ollama:11434/v1`.

## What it does

- **Translate.** In a translation that is still empty, press `/` and choose **Have AI translate it**. How that goes on is under [Another language](write.md#another-language).
- **Answer.** Ask a question in the search of the [writing help](write.md).
- **Make blocks and widgets.** Say what you want under [Settings, Blocks](blocks.md), or after `/`, **Widget**.

For each of these, the text it is about goes to the service. No text of yours is sent otherwise: **Test** sends a word of its own.

## The token

The token stays on the server. It is never shown again, not sent to other browsers or to agents, and left out of backups. After restoring one, enter it again. On your own machine it is locked before it is stored, and `lock.key` in the data folder opens it. On Cloudflare it lies in the database of your Worker as it is. Changing the Base URL to another host deletes the custom token.

A service can also be [set on the server](server.md#settings-from-outside). One that is set up on this page goes before it.
