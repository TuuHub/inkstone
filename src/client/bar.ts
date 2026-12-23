// The buttons at the right of the line over a text, as they stand there. Any of
// them can be under More instead, which is picked in the settings. A phone has
// room for few, and shows what is needed while writing.

import { t } from '#core/shared/words.ts';
import type { Any } from './parts.tsx';

export const BAR = [
  ['preview', t('Preview'), 'eye'],
  ['find', t('Find and replace'), 'search'],
  ['share', t('Share'), 'people'],
  ['comments', t('Comments@margin'), 'comment'],
  ['speech', t('Speech'), 'wave'],
  ['panel', t('Properties'), 'panel'],
] as const satisfies readonly Any[];
export type BarButton = (typeof BAR)[number][0];
