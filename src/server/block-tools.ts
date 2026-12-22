// Blocks of the owner's own, for agents: what there is, and how a new one is made.

import type { BlockFields } from '../shared/blocks/define.ts';
import { readBlock, writeBlock } from '../shared/blocks/file.ts';
import { guideFor } from '../shared/blocks/guide.ts';
import type { Block } from '../shared/model.ts';
import type { Agent } from './auth.ts';
import type { Shelf } from './blocks.ts';
import type { Desk } from './library-tools.ts';
import { Mistake } from './mistake.ts';
import type { Releases } from './release.ts';
import { string, type Tool } from './tool.ts';

export function blockTools({ change, store, config }: Pick<Desk, 'change' | 'store' | 'config'>, shelf: Shelf, releases: Releases, agent: Agent): Tool[] {
  const own = (name: unknown): Block | undefined => store.list('block').find((block) => block.name === String(name).toLowerCase());
  const whole = (block: BlockFields) => ({ block: block.name, made: own(block.name) ? 'here' : 'built in', file: writeBlock(block) });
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
        if (name === undefined) return { blocks: [...shelf.now.all.values()].map((block) => ({ block: block.name, label: block.label, form: block.form, about: block.about, example: block.example, made: own(block.name) ? 'here' : 'built in' })) };
        const block = shelf.now.all.get(String(name).toLowerCase());
        if (!block) throw new Mistake(`There is no block "${String(name)}". list_blocks shows them.`);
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
        if (was !== undefined && !known) throw new Mistake(`The owner has no block "${String(was)}".`);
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
