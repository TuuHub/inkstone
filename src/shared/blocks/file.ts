// One definition as a file: what somebody sends to somebody else.

import { BLOCK_CHECKS, NEW_BLOCK, troubleIn, type BlockFields } from './define.ts';

const PARTS = Object.keys(NEW_BLOCK) as (keyof BlockFields)[];

/** Only what it says; what was left empty is left out. */
export const writeBlock = (block: BlockFields): string =>
  `${JSON.stringify({ inkstone: 'block', ...Object.fromEntries(PARTS.filter((part) => JSON.stringify(block[part]) !== JSON.stringify(NEW_BLOCK[part])).map((part) => [part, block[part]])) }, null, 2)}\n`;

/** Null for a file that is no block, or not one that works. */
export function readBlock(text: string): BlockFields | null {
  let said: Record<string, unknown>;
  try { said = JSON.parse(text) as Record<string, unknown>; } catch { return null; }
  if (said?.inkstone !== 'block') return null;
  const block = Object.fromEntries(PARTS.map((part) => [part, said[part] ?? NEW_BLOCK[part]])) as unknown as BlockFields;
  return PARTS.every((part) => BLOCK_CHECKS[part](block[part])) && (block.template || block.frame) && !troubleIn(block).length ? block : null;
}
