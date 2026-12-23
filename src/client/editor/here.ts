// The text that is open for writing, for what stands outside of it.

import type { Editor } from '@tiptap/core';

import type { SlashItem } from './Slash.tsx';

export interface Here { editor: Editor; body: string; lang: string; items: () => SlashItem[] }

let here: Here | null = null;
export const openText = (): Here | null => here;
export function holdHere(next: Here): () => void {
  here = next;
  return () => { if (here === next) here = null; };
}
