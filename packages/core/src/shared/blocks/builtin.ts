// The blocks every Inkstone has. Nothing here is possible for these alone: each
// is a definition that anyone could have written, in the look of the page it is
// on. The conversation and the poem are drawn with the sheets of @bunizao/blocks.
// A block of the same name in the library takes its place.

import * as sheets from '@bunizao/blocks/styles';

import type { SongSource } from '../../../../text/src/songs.ts';
import { t } from '../words.ts';
import { NEW_BLOCK, type BlockFields } from './define.ts';

const conversation = (): BlockFields => ({
  ...NEW_BLOCK,
  name: 'conversation', label: t('Conversation'), icon: '', form: 'lines', line: '{who}: {text}',
  words: ['chat', 'dialogue', 'message', 'duihua', 'dh', 'liaotian', '聊天'],
  fields: [
    { key: 'names', label: t('Names'), type: 'switch', start: 'on' },
    { key: 'avatars', label: t('Faces'), type: 'switch', start: 'on' },
    { key: 'tints', label: t('Tinted bubbles'), type: 'switch', start: 'on' },
    { key: 'me', label: t('Own side'), type: 'list', start: 'me, you, 我, 你' },
  ],
  about: 'A chat, one message a line as `name: words`. `me`, `you`, `我` or `你` is the own side, on the right; with none of them, whoever speaks first is. An indented line goes on in the same bubble. `---` or `--- later` divides. `+ ❤️ 👍×2` reacts to the message above. `@ada [Ada Lovelace] avatar=https://… accent=#4e7a5e` says who ada is.',
  example: `${t('me')}: ${t('Going up the hill on Saturday?')}\n${t('Ada')}: ${t('Yes! When do we leave?')}\n${t('me')}: ${t('At eight, at the foot of it')}\n${t('Ada')}: ${t('Good, I will bring breakfast')}\n+ ❤️`,
  template: '{{chat}}',
  css: `${sheets.conversation}
.conv-thread { --conv-tone: var(--ink-accent, #3e8bd8); --conv-radius: var(--ink-radius, 16px); }`,
  plain: '{{chat}}',
});

const poem = (): BlockFields => ({
  ...NEW_BLOCK,
  name: 'poem', label: t('Poem'), form: 'quote',
  words: ['verse', 'poetry', 'shi', 'shige', '诗歌'],
  fields: [{ key: 'center', label: t('Centred'), type: 'switch' }, { key: 'plain', label: t('Plain letters'), type: 'switch' }],
  about: 'Verse, as a quote: `> [!poem] Title`, then a line for each line and an empty one between stanzas. A last line `— name` says whose it is. `[center]` after the title centres it.',
  example: `[!poem] ${t('Quiet night')}\n${t('Moonlight before my bed')}\n${t('perhaps frost on the ground')}\n— ${t('Li Bai')}`,
  template: `<blockquote class="poem{{#if center}} poem--center{{/if}}{{#if plain}} poem--plain{{/if}}">{{#if title}}<p class="poem__title">{{title}}</p>{{/if}}{{content}}{{#if by}}<cite class="poem__by">— {{by}}</cite>{{/if}}</blockquote>`,
  css: `${sheets.poem}
.poem { --poem-margin: 0; --poem-radius: var(--ink-radius, 16px); font-family: var(--ink-serif); }
.poem--plain { font-family: inherit; }`,
  plain: `{{#if title}}<p><strong>{{title}}</strong></p>{{/if}}{{content}}{{#if by}}<p>— {{by}}</p>{{/if}}`,
});

const music = (sources: SongSource[]): BlockFields => ({
  ...NEW_BLOCK,
  name: 'music', label: t('Music'),
  fields: ['id', ...sources.map(({ key }) => key)].map((key) => ({ key, label: key, type: 'number' as const, min: 1 })),
  about: 'A song, by its number at Apple Music.',
  template: `{{#if url}}<a class="song" href="{{url}}" target="_blank">{{#if artwork}}<img src="{{artwork}}" alt="" width="56" height="56">{{/if}}<span class="words"><b>{{song}}</b>{{#if artist}}<small>{{artist}}</small>{{/if}}</span></a>{{else}}<p class="song"><span class="words"><b>{{song}}</b>{{#if artist}}<small>{{artist}}</small>{{/if}}</span></p>{{/if}}`,
  css: `.song { display: flex; align-items: center; gap: .85em; margin: 0; padding: .6em; border-radius: var(--ink-radius, 14px); background: var(--ink-fill); color: inherit; text-decoration: none; }
.song img { flex: none; width: 56px; height: 56px; margin: 0; border-radius: calc(var(--ink-radius, 14px) * .65); object-fit: cover; }
.words { display: flex; flex-direction: column; min-width: 0; line-height: 1.45; }
.words b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.words small { font-size: .85em; color: var(--ink-soft); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`,
  plain: '<p>{{#if url}}<a href="{{url}}">{{song}}</a>{{else}}{{song}}{{/if}}{{#if artist}} · {{artist}}{{/if}}</p>',
});

export const builtIn = (sources: SongSource[] = []): BlockFields[] => [conversation(), poem(), music(sources)];
