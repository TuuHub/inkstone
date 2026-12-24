// Lines that somebody says, as a conversation. How it looks is not made here:
// that is @bunizao/blocks, which other sites draw their conversations with too.

import { DEFAULT_OPTIONS, newSpeaker, renderInline, renderThread, type Item, type Reaction, type Speaker } from '@bunizao/blocks/conversation';

import { t } from '../words.ts';
import type { Line } from './read.ts';
import { escapeHtml, isSource } from './safe.ts';
import type { Value } from './template.ts';

const words = (value: unknown) => (typeof value === 'string' ? value : '');
const reaction = (plus: string): Reaction => { const [emoji = '', count] = plus.split(' '); return { emoji, count: Number(count) || 1 }; };
const plusOf = ({ plus }: Line) => (Array.isArray(plus) ? plus : []);

function speakerOf(line: Line): Speaker {
  const avatar = words(line.avatar);
  const options = (Object.keys(DEFAULT_OPTIONS) as (keyof typeof DEFAULT_OPTIONS)[]).filter((name) => line[name] === 'on' || line[name] === 'off');
  return {
    ...newSpeaker(words(line.who)), label: words(line.name) || words(line.who), me: line.own === true, accent: words(line.accent),
    // An address that will not be let through leaves the letters of the name.
    avatar: /^(?:[a-z]+:|\/|#)/iu.test(avatar) && !isSource(avatar) ? '' : avatar,
    options: Object.fromEntries(options.map((name) => [name, line[name] === 'on'])),
  };
}

/** What `{{chat}}` stands for in a template. `values`: the fields of the block, which may turn names, faces and tints off. */
export function chatOf(lines: Line[], values: Record<string, Value>): string {
  const items: Item[] = [];
  for (const line of lines) {
    const last = items.at(-1);
    if (line.rule) { items.push({ type: 'note', text: words(line.label) }); continue; }
    if (!line.who) { items.push({ type: 'note', text: words(line.text) }); continue; }
    const bubble = { text: words(line.text), reactions: plusOf(line).map(reaction) };
    if (line.same && last?.type === 'group') last.bubbles.push(bubble);
    else items.push({ type: 'group', speaker: speakerOf(line), bubbles: [bubble] });
  }
  const on = (name: keyof typeof DEFAULT_OPTIONS) => values[name] !== false;
  return renderThread({ items, options: { names: on('names'), avatars: on('avatars'), tints: on('tints') } }, { reactionsLabel: t('Reactions') });
}

/** The same for feeds and mail. */
export const plainChatOf = (lines: Line[]): string => lines.map((line) => (line.rule
  ? `<hr>${line.label ? `<p>${escapeHtml(words(line.label))}</p>` : ''}`
  : `<p>${line.name ? `<strong>${escapeHtml(words(line.name))}</strong>: ` : ''}${renderInline(words(line.text))}${plusOf(line).map((plus) => ` ${escapeHtml(plus)}`).join('')}</p>`)).join('\n');
