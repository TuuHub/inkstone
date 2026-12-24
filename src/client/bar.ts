// The buttons at the right of the line over a text, in the order of how often
// they are used. Any of them can be under More instead, which is picked in the
// settings: the last two begin there. A phone has room for few, and shows what is
// needed while writing.

import { t } from '#core/shared/words.ts';
import type { Any } from './parts.tsx';

export const BAR = [
  ['preview', t('Preview'), 'eye'],
  ['panel', t('Side panel'), 'panel'],
  ['find', t('Find and replace'), 'search'],
  ['share', t('Share'), 'people'],
] as const satisfies readonly Any[];
export type BarButton = (typeof BAR)[number][0];
