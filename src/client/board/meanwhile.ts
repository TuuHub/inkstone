// Somebody else changed a board while it was open here, an agent for one. What both did is kept.

import { drawScene } from '#core/shared/board/draw.ts';
import { mergeScenes } from '#core/shared/board/merge.ts';
import { readScene, type Scene } from '#core/shared/board/scene.ts';
import { wholeOf } from '../sync/files.ts';

const sceneOf = async (picture: Blob) => readScene(await picture.text());
/** A thing keeps its id and seed for as long as it lives: one in common makes it the same board. */
const marks = ({ elements }: Scene) => elements.map(({ id, seed }) => `${id} ${seed}`);

export interface Both { /** The picture in the text that theirs is. */ src: string; picture: Blob; w: number; h: number }

/** `was`: what the board was opened from. `others`: the drawings that are in the text now. Null when none of them came from it. */
export async function meanwhile(was: string, mine: Blob, others: string[]): Promise<Both | null> {
  const base = await wholeOf(was).then(sceneOf).catch(() => null);
  const saved = base && await sceneOf(mine);
  if (!base || !saved) return null;
  const known = new Set(marks(base));
  for (const src of others) {
    const theirs = await wholeOf(src).then(sceneOf).catch(() => null);
    if (!theirs || !marks(theirs).some((mark) => known.has(mark))) continue;
    const svg = await drawScene(mergeScenes(base, saved, theirs));
    const side = (name: string) => Math.ceil(Number(new RegExp(`<svg[^>]*?\\s${name}="([\\d.]+)"`, 'u').exec(svg)?.[1]));
    return { src, picture: new Blob([svg], { type: 'image/svg+xml' }), w: side('width'), h: side('height') };
  }
  return null;
}
