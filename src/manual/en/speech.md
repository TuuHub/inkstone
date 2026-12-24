# Speech

Inkstone can read a post out with a synthetic voice. Readers get a player that marks the paragraph being read. You decide on the voice, the style and what is said, down to one paragraph.

## Connect a speech service

Under **Settings, Speech**, pick a service and enter its API token.

| Service | What you need |
| --- | --- |
| Gemini | A key from [Google AI Studio](https://aistudio.google.com/apikey). In the free tier Google may use what you send to improve its products. |
| OpenAI | A key from the [OpenAI platform](https://platform.openai.com/api-keys) |
| Custom | The Base URL of any service with an OpenAI-style `/audio/speech`, such as `https://example.com/v1`, with its model and voice. The token is optional. |

Claude does not produce speech, so it is not in the list.

**Model** is set to the latest version of a line, so there is nothing to update. Inkstone looks for a new version when you open this page, or when the present one stops working, and not in between. A new version reads whatever is generated from then on; if it does not work for you, the version before it does. What was generated earlier stays as it is and is not paid for again. To stay with one version, choose a model by its version number.

The token stays on the server. It is never shown again, not sent to other browsers or to agents, and left out of backups. After restoring one, enter it again. Changing the Base URL to another host deletes the custom token.

## Voice and style

Press play on a voice to hear it. Under **Reading style**, say in your own words how to read: tone, pace, pauses. **Preview** reads the line below in the chosen voice. Every preview is kept under **Recent previews**, so you can compare a few and use the one you like.

With a custom service, the style is sent as `instructions`. Not every service follows them.

**Pronunciation** replaces a word by how it is said, in every post.

**What is read** adds captions, footnotes, tables or code to the paragraphs. They are off at first.

## Read a post out

Open the side panel at the right of a post and choose **Speech**. It lists the paragraphs. On a phone, choose **Properties** under `⋯` first.

- Point at a paragraph and press play to generate and hear only that one. On a phone, open the paragraph first.
- Press **Generate** at the bottom for the rest. Beside it stands how many paragraphs are left, how long they are and about what they cost.
- Click a paragraph to change what is said without changing the post, to add a pause or a whisper, to give it a style of its own, or to skip it.
- The button at the top right sets a style for this post.

After you edit a post, only the changed paragraphs have to be generated again.

## For readers

Once every paragraph is there, the reading goes out with the post when you publish. If the post is already out, press **Update post**. The player says that the voice is AI, as the services ask for.

With **Generate on publishing**, missing paragraphs are generated after each publication and added when they are ready. The post does not wait for them.

With **Player** set to **Set by the theme**, your site draws the player itself. See [Connect by API](api.md#speech).

## Cost

You pay the service, not Inkstone. The amounts shown are estimates from its list prices, and a model that has just come out is counted at the price of the one before it. At the **monthly limit** nothing more is generated until the next month. Inkstone does not know the prices of a custom service, so the limit does not cover it.

## If it does not work

| It says | What to look at |
| --- | --- |
| The service rejected the API token | Whether the token is complete, still valid, and allowed to use the model. |
| The service is busy | Its limits for your account. Wait a minute and generate again; what is done is kept. |
| This address is inside the server’s own network | Whoever runs the server can allow it with [`SPEECH_INSIDE`](server.md#settings-from-outside). |
| The reading differs from the text | The voice left something out or added something, three times over. Generate again, or shorten the paragraph. |
