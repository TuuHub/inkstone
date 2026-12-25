// Blocks of the owner's own, for agents: what there is, and how a new one is made.

import type { BlockFields } from '../shared/blocks/define.ts';
import type { Blocks } from '../shared/blocks/draw.ts';
import { readBlock, writeBlock } from '../shared/blocks/file.ts';
import { guideFor } from '../shared/blocks/guide.ts';
import type { Block } from '../shared/model.ts';
import type { Agent } from './auth.ts';
import type { Shelf } from './blocks.ts';
import type { Desk } from './library-tools.ts';
import { Mistake, missing } from './mistake.ts';
import type { Releases } from './release.ts';
import { string, type Tool } from './tool.ts';

/** The blocks only this library has, each with how it is written. */
function written({ grammar, code }: Blocks): Record<string, string> {
  return Object.fromEntries([
    ...Object.entries(grammar).filter(([name, rule]) => !rule.moves && name !== 'music').map(([name, { kind, attributes = {}, about }]) => {
      const takes = Object.entries(attributes).map(([key, rule]) => (rule.required ? ` ${key}=…` : ` (${key}=…)`)).join('');
      return [name, `[!${name}${takes}] ${kind === 'inline' ? 'opens the first line of a quote' : 'on a line of its own'}${about ? `. ${about}` : ''}`];
    }),
    ...Object.entries(code).map(([language, { about, start }]) => [language, `A fenced block marked "${language}"${about ? `. ${about}` : ''}${start ? ` For example:\n\`\`\`${language}\n${start}\n\`\`\`` : ''}`]),
  ]);
}
/** So an agent can use them as the owner does. */
export function ownBlocks(blocks: Blocks): string {
  const lines = Object.values(written(blocks));
  return lines.length ? `\n\nThere is also:\n${lines.map((line) => `- ${line}`).join('\n')}` : '';
}
/** Only what they are called, in so many letters at the most. */
export function namedBlocks(blocks: Blocks, room: number): string {
  const all = Object.keys(written(blocks));
  const say = (count: number) => `\n\nlist_blocks says how these are written too: ${all.slice(0, count).join(', ')}${count < all.length ? ` and ${all.length - count} more` : ''}.`;
  let count = all.length;
  while (count > 0 && say(count).length > room) count -= 1;
  return count ? say(count) : '';
}

export function blockTools({ change, store, config }: Pick<Desk, 'change' | 'store' | 'config'>, shelf: Shelf, releases: Releases, agent: Agent): Tool[] {
  const own = (name: unknown): Block | undefined => store.get('block', String(name)) ?? store.list('block').find((block) => block.name === String(name).toLowerCase());
  const whole = (block: BlockFields) => ({ block: block.name, made: own(block.name) ? 'here' as const : 'built in' as const, file: writeBlock(block) });
  const mine = () => { if (agent.spaces !== null) throw new Mistake('This is for the whole library, and you may only work in some spaces of it.'); };
  const sample = (block: BlockFields) => {
    if (!block.example) return {};
    const { html, plain } = shelf.sample(block);
    return { drawn: html, in_feeds: plain };
  };
  return [
    {
      name: 'list_blocks',
      description: 'The blocks a text can hold besides the usual ones, with how to write each. With a name, that one as a file.',
      needs: 'read',
      properties: { block: string('Its name.') },
      run: ({ block: name }) => {
        if (name === undefined) {
          const { all } = shelf.now;
          return { blocks: [
            ...[...all.values()].map((block) => ({ block: block.name, label: block.label, form: block.form, about: block.about, example: block.example, made: own(block.name) ? 'here' as const : 'built in' as const })),
            ...Object.entries(written(shelf.now)).filter(([one]) => !all.has(one)).map(([block, how]) => ({ block, how, made: 'by the site' as const })),
          ] };
        }
        const block = shelf.now.all.get(String(name).toLowerCase());
        if (!block) throw missing(`There is no block "${String(name)}". list_blocks shows them.`);
        return whole(block);
      },
    },
    {
      name: 'how_to_make_a_block',
      description: 'How to design a new kind of block and what its file looks like. Read it before the first save_block.',
      needs: 'read',
      properties: {},
      run: () => guideFor(config.origin),
    },
    {
      name: 'save_block',
      description: 'Makes a block of the owner\'s own, or changes one. Readers see it finished on any site: it needs no code there. how_to_make_a_block says how to write one; list_blocks gives one that is there. A built-in one saved under its own name is replaced by yours. Posts that are out keep the look they went out with until redraw_blocks.',
      needs: 'manage',
      properties: { file: string('The whole file of the block.'), was: string('What it was called, when the file gives one that is there another name.') },
      required: ['file'],
      run: ({ file, was }) => {
        mine();
        const read = readBlock(String(file));
        if (!read) throw new Mistake('There is no block in this. It begins with a line of ---, and says `block: its-name` before the next one. how_to_make_a_block has all of it.');
        if (read.trouble.length) throw new Mistake(`${read.trouble.map(({ line, message }) => `${line ? `Line ${line}: ` : ''}${message}.`).join('\n')}`);
        const next = read.block!;
        const known = own(was ?? next.name);
        if (was !== undefined && !known) throw missing(`The owner has no block "${String(was)}".`);
        if (was !== undefined && next.name !== known!.name && shelf.now.all.has(next.name)) throw new Mistake(`Another one goes by the name "${next.name}".`);
        const said = change({ model: 'block', record: known?.id ?? crypto.randomUUID(), op: known ? 'update' : 'create', set: { ...next } }, agent);
        return { block: next.name, ...said, page: `${config.origin}/settings/blocks/${next.name}`, ...sample(next), posts_with_the_old_look: releases.waiting(next.name).length };
      },
    },
    {
      name: 'redraw_blocks',
      description: 'Gives the posts that are out the blocks as they are defined now, or only one of them, and tells their sites. The words stay as they went out.',
      needs: 'manage',
      outside: true,
      properties: { block: string('Only this one: its name.') },
      run: ({ block }) => { mine(); return { redrawn: releases.redraw(block === undefined ? undefined : String(block).toLowerCase()).length }; },
    },
  ];
}
