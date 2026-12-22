// Blocks of the owner's own, for agents: what there is, and how a new one is made.

import { BLOCK_FORMS, BLOCK_CHECKS, FIELD_TYPES, NEW_BLOCK, troubleIn, type BlockFields } from '../shared/blocks/define.ts';
import type { Block } from '../shared/model.ts';
import type { Agent } from './auth.ts';
import type { Shelf } from './blocks.ts';
import type { Desk } from './library-tools.ts';
import { Mistake } from './mistake.ts';
import type { Releases } from './release.ts';
import { flag, list, string, type Tool } from './tool.ts';

const PARTS: Record<keyof BlockFields, object> = {
  name: string('What texts call it by: a small latin word such as restaurant.'),
  label: string('What the insert menu calls it, in the owner\'s language.'),
  icon: string('One emoji, or empty.'),
  words: list('More to find it by in the menu.'),
  form: string('mark: `[!name key=value]` alone on a line, for something with a few facts. lines: a fenced block marked with its name, one thing a line. quote: a quote that begins `[!name] Title` and holds any text.', { enum: BLOCK_FORMS }),
  fields: list('What is filled in, in order. In lines and quotes these are extras.', {
    type: 'object',
    properties: {
      key: string('Small latin word, used in the text and the template.'), label: string('What the form calls it.'), type: string('long may have line breaks. list is parted by commas. switch is on or off.', { enum: FIELD_TYPES }),
      required: flag('Nothing is shown without it.'), options: list('For a choice.'), min: { type: 'number' }, max: { type: 'number' }, start: string('What it is when nothing was filled in.'),
    },
    required: ['key', 'label', 'type'],
  }),
  line: string('For lines: how one reads, such as `{who}: {text}` or `{year} {event}`. The template has them in {{#each lines}} … {{/each}} under those names.'),
  template: string('HTML with blanks: {{key}}, {{stars key}}, {{host key}}, {{#if key}} … {{else}} … {{/if}} (also `not key`, `key = word`, `key in listkey`, `key is address`), {{#each key}} … {{it}} … {{/each}}. A quote also has {{title}}, {{content}} and {{by}}. No scripts, frames or forms: they are taken out.'),
  css: string('Its styles. They only reach this block; `&` is its box. Use currentColor and color-mix() so it fits a light page and a dark one, and em for sizes.'),
  frame: string('Instead of a template: an https page to show in a frame, with blanks: https://example.com/embed/{key}.'),
  height: { type: 'number', description: 'Of the frame, in pixels. 0 for the shape of a film.' },
  plain: string('Another template for feeds and mail, where there are no styles. Made from the first when empty.'),
  from: list('Addresses it stands for, with blanks: https://example.com/watch?v={key}. One pasted into a text becomes the block.'),
  about: string('For agents: when to use it, and how to write one.'),
  example: string('One as it stands in a text, without the fence or the > of a quote.'),
};

export function blockTools({ change, store }: Pick<Desk, 'change' | 'store'>, shelf: Shelf, releases: Releases, agent: Agent): Tool[] {
  const own = (name: unknown): Block | undefined => store.list('block').find((block) => block.name === String(name).toLowerCase());
  const whole = ({ name }: { name: string }) => {
    const block = shelf.now.all.get(name)!;
    const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = block as Block;
    return { ...rest, made: own(name) ? 'here' : 'built in' };
  };
  const mine = () => { if (agent.spaces !== null) throw new Mistake('This is for the whole library, and you may only work in some spaces of it.'); };
  const sample = (block: BlockFields) => {
    if (!block.example) return {};
    const { html, plain } = shelf.sample(block);
    return { drawn: html, in_feeds: plain };
  };
  return [
    {
      name: 'list_blocks',
      description: 'The blocks a text can hold besides the usual ones, with how to write each. With a name, all of that one: its fields, template and styles.',
      needs: 'read',
      properties: { block: string('Its name.') },
      run: ({ block: name }) => {
        if (name === undefined) return { blocks: [...shelf.now.all.values()].map((block) => ({ block: block.name, label: block.label, form: block.form, about: block.about, example: block.example, made: own(block.name) ? 'here' : 'built in' })) };
        const block = shelf.now.all.get(String(name).toLowerCase());
        if (!block) throw new Mistake(`There is no block "${String(name)}". list_blocks shows them.`);
        return whole(block);
      },
    },
    {
      name: 'save_block',
      description: 'Makes a block of the owner\'s own, or changes one. Readers see it finished on any site: it needs no code there. Give what is new and leave out the rest. A built-in one saved under its own name is replaced by yours. Posts that are out keep the look they went out with until redraw_blocks.',
      needs: 'publish',
      properties: { block: string('The one to change: its name. A new one when left out.'), ...PARTS },
      run: ({ block: name, ...input }) => {
        mine();
        const known = name === undefined ? undefined : own(name);
        const built = name === undefined ? undefined : shelf.now.all.get(String(name).toLowerCase());
        if (name !== undefined && !built) throw new Mistake(`There is no block "${String(name)}". list_blocks shows them.`);
        const bad = Object.entries(input).find(([part, value]) => !BLOCK_CHECKS[part as keyof BlockFields]?.(value));
        if (bad) throw new Mistake(`"${bad[0]}" will not do${bad[0] === 'name' || bad[0] === 'fields' ? ': names and keys are small latin letters, digits and hyphens, each once' : ''}.`);
        if (!known && !built && !input.name) throw new Mistake('A new block needs a name.');
        const { id: _i, createdAt: _c, updatedAt: _u, ...from } = { ...NEW_BLOCK, ...built } as Block;
        const next: BlockFields = { ...from, ...input as Partial<BlockFields> };
        const trouble = troubleIn(next);
        if (trouble.length) throw new Mistake(trouble.map(({ part, line, message }) => `${part}${line ? `, line ${line}` : ''}: ${message}.`).join(' '));
        if (!next.template && !next.frame) throw new Mistake('It needs a template or a frame, or readers would see nothing.');
        change({ model: 'block', record: known?.id ?? crypto.randomUUID(), op: known ? 'update' : 'create', set: known ? input : { ...next } }, agent);
        return { ...whole(next), ...sample(next), posts_with_the_old_look: releases.waiting(next.name).length };
      },
    },
    {
      name: 'redraw_blocks',
      description: 'Gives the posts that are out the blocks as they are defined now, or only one of them, and tells their sites. The words stay as they went out.',
      needs: 'publish',
      outside: true,
      properties: { block: string('Only this one: its name.') },
      run: ({ block }) => { mine(); return { redrawn: releases.redraw(block === undefined ? undefined : String(block).toLowerCase()).length }; },
    },
  ];
}
