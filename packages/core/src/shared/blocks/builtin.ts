// The blocks every Inkstone has. Nothing here is possible for these alone: each
// is a definition that anyone could have written, in the look of the page it is
// on. A block of the same name in the library takes its place.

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
    { key: 'me', label: t('Own side'), type: 'list', start: 'me, you, 我, 你' },
  ],
  about: 'A chat, one message a line as `name: words`. `me`, `you`, `我` or `你` is the own side, on the right; with none of them, whoever speaks first is. An indented line goes on in the same bubble. `---` or `--- later` divides. `+ ❤️ 👍×2` puts reactions on the message above. `@ada [Ada Lovelace] avatar=https://…` gives a name and a face to whoever is called ada.',
  example: `${t('me')}: ${t('Going up the hill on Saturday?')}\n${t('Ada')}: ${t('Yes! When do we leave?')}\n${t('me')}: ${t('At eight, at the foot of it')}\n${t('Ada')}: ${t('Good, I will bring breakfast')}\n+ ❤️`,
  template: `<div class="thread">
{{#each lines}}{{#if rule}}
  <p class="rule">{{label}}</p>
{{else}}
  <div class="turn{{#if own}} own{{/if}}{{#if same}} same{{/if}}">
    {{#if not same}}{{#if not own}}{{#if names}}{{#if name}}
    <p class="name">{{#if avatars}}{{#if avatar is address}}<img src="{{avatar}}" alt="">{{else}}{{#if avatar}}<span>{{avatar}}</span>{{/if}}{{/if}}{{/if}}{{name}}</p>
    {{/if}}{{/if}}{{/if}}{{/if}}
    <div class="bubble"><span>{{text}}</span>{{#if plus}}<small class="plus">{{#each plus}}<span>{{it}}</span>{{/each}}</small>{{/if}}</div>
  </div>
{{/if}}{{/each}}
</div>`,
  css: `.thread { display: flex; flex-direction: column; gap: .25em; line-height: 1.55; }
.turn { display: flex; flex-direction: column; align-items: flex-start; margin-top: .6em; }
.turn.own { align-items: flex-end; }
.turn.same { margin-top: 0; }
.name { display: flex; align-items: center; gap: .4em; margin: 0 0 .25em .2em; font-size: .8em; color: var(--ink-soft); }
.name img { width: 1.6em; height: 1.6em; border-radius: 50%; object-fit: cover; margin: 0; }
.bubble { position: relative; max-width: 78%; padding: .5em .95em; border-radius: var(--ink-radius, 1.15em); background: var(--ink-fill, color-mix(in srgb, currentColor 8%, transparent)); overflow-wrap: anywhere; }
.own .bubble { background: color-mix(in srgb, currentColor 17%, transparent); }
.plus { position: absolute; right: -.5em; bottom: -.75em; display: flex; gap: .3em; font-size: .85em; line-height: 1; }
.turn:has(.plus) { margin-bottom: .7em; }
.rule { margin: .9em 0 .3em; text-align: center; font-size: .8em; color: var(--ink-soft, color-mix(in srgb, currentColor 55%, transparent)); }
.rule:empty { height: 1px; background: var(--ink-line); }
@supports (color: oklch(from red l c h)) {
  .own .bubble { background: var(--ink-accent); }
  .own .bubble > span { color: var(--ink-on-accent); }
}`,
  plain: `{{#each lines}}{{#if rule}}<hr>{{else}}<p>{{#if name}}<strong>{{name}}</strong>: {{/if}}{{text}}{{#each plus}} {{it}}{{/each}}</p>
{{/if}}{{/each}}`,
});

const poem = (): BlockFields => ({
  ...NEW_BLOCK,
  name: 'poem', label: t('Poem'), form: 'quote',
  words: ['verse', 'poetry', 'shi', 'shige', '诗歌'],
  fields: [{ key: 'center', label: t('Centred'), type: 'switch' }, { key: 'plain', label: t('Plain letters'), type: 'switch' }],
  about: 'Verse, as a quote: `> [!poem] Title`, then a line for each line and an empty one between stanzas. A last line `— name` says whose it is. `[center]` after the title centres it.',
  example: `[!poem] ${t('Quiet night')}\n${t('Moonlight before my bed')}\n${t('perhaps frost on the ground')}\n— ${t('Li Bai')}`,
  template: `<div class="poem{{#if center}} center{{/if}}{{#if plain}} plain{{/if}}">
{{#if title}}<p class="title">{{title}}</p>{{/if}}
<div class="verse">{{content}}</div>
{{#if by}}<p class="by">— {{by}}</p>{{/if}}
</div>`,
  css: `.poem { line-height: 2; font-family: var(--ink-serif); }
.poem.plain { font-family: inherit; }
.poem.center { text-align: center; }
.title { margin: 0 0 .6em; font-weight: 600; }
.verse p { margin: 0 0 1em; }
.verse p:last-child { margin-bottom: 0; }
.by { margin: .6em 0 0; font-size: .9em; color: var(--ink-soft); }`,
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
