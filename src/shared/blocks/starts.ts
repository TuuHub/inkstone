// What a new block can begin as: one of each kind, small enough to be read.

import { t } from '../words.ts';
import { NEW_BLOCK, type BlockFields } from './define.ts';

const LINE = 'color-mix(in srgb, currentColor 14%, transparent)';

export const STARTS: { id: string; label: string; block: BlockFields }[] = [
  {
    id: 'card',
    label: t('Card@block'),
    block: {
      ...NEW_BLOCK,
      name: 'card', label: t('Card@block'), form: 'mark',
      fields: [
        { key: 'title', label: t('Title'), type: 'text', required: true },
        { key: 'note', label: t('Note@field'), type: 'long' },
        { key: 'picture', label: t('Picture'), type: 'picture' },
        { key: 'link', label: t('Link'), type: 'link' },
      ],
      template: `<div class="card">
  {{#if picture}}<img src="{{picture}}" alt="">{{/if}}
  <div>
    <b>{{title}}</b>
    {{#if note}}<p>{{note}}</p>{{/if}}
    {{#if link}}<a href="{{link}}">{{host link}}</a>{{/if}}
  </div>
</div>`,
      css: `.card { display: flex; gap: 1em; padding: 1em; border: 1px solid ${LINE}; border-radius: 12px; line-height: 1.6; }
.card img { width: 8em; height: 6em; margin: 0; border-radius: 8px; object-fit: cover; }
.card p { margin: .2em 0 0; }
.card a { font-size: .85em; color: inherit; opacity: .65; }`,
      example: `[!card title="${t('Noodles by the bridge')}" note="${t('Only at noon. Come early.')}" link=https://example.com]`,
    },
  },
  {
    id: 'timeline',
    label: t('Timeline'),
    block: {
      ...NEW_BLOCK,
      name: 'timeline', label: t('Timeline'), form: 'lines', line: '{when} {what}',
      template: `<ol class="times">
{{#each lines}}{{#if not rule}}
  <li><time>{{when}}</time><span>{{what}}</span></li>
{{/if}}{{/each}}
</ol>`,
      css: `.times { list-style: none; margin: 0; padding: 0 0 0 1.2em; border-left: 1px solid ${LINE}; line-height: 1.6; }
.times li { position: relative; margin: 0; padding: .35em 0; }
.times li::before { content: ''; position: absolute; left: calc(-1.2em - 3.5px); top: 1em; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.times time { display: inline-block; min-width: 4em; margin-right: .6em; opacity: .6; }`,
      example: `2019 ${t('Bought the domain')}\n2022 ${t('Wrote the first long one')}\n2026 ${t('Moved everything here')}`,
    },
  },
  {
    id: 'box',
    label: t('Box'),
    block: {
      ...NEW_BLOCK,
      name: 'box', label: t('Box'), form: 'quote',
      template: `<div class="box">
  {{#if title}}<b class="title">{{title}}</b>{{/if}}
  <div class="inside">{{content}}</div>
</div>`,
      css: `.box { padding: 1em 1.2em; border-radius: 12px; background: color-mix(in srgb, currentColor 5%, transparent); }
.title { display: block; margin-bottom: .4em; }
.inside > :first-child { margin-top: 0; }
.inside > :last-child { margin-bottom: 0; }`,
      example: `[!box] ${t('Before you start')}\n${t('Everything below was done on one afternoon.')}`,
    },
  },
  {
    id: 'page',
    label: t('Page of a site'),
    block: {
      ...NEW_BLOCK,
      name: 'page', label: t('Page of a site'), form: 'mark',
      fields: [{ key: 'id', label: t('Number@id'), type: 'text', required: true }],
      frame: 'https://example.com/embed/{id}', from: ['https://example.com/watch/{id}'],
      example: '[!page id=1]',
    },
  },
];
