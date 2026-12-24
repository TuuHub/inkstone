// The buttons at the right of the line over a text, in the order of how often
// they are used. Any of them can be under More instead, which is picked in the
// settings: the last three begin there, and comments come up once there are any.
// A phone has room for few, and shows what is needed while writing.

import { t } from '#core/shared/words.ts';
import type { Any } from './parts.tsx';

export const BAR = [
  ['preview', t('Preview'), 'eye'],
  ['panel', t('Properties'), 'panel'],
  ['comments', t('Comments@margin'), 'comment'],
  ['find', t('Find and replace'), 'search'],
  ['share', t('Share'), 'people'],
  ['speech', t('Speech'), 'wave'],
] as const satisfies readonly Any[];
export type BarButton = (typeof BAR)[number][0];
