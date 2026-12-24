// The buttons at the right of the line over a text, as they stand there. Any of
// them can be under More instead, which is picked in the settings: what is used
// now and then begins there, and comments come up once there are any. A phone
// has room for few, and shows what is needed while writing.

import { t } from '#core/shared/words.ts';
import type { Any } from './parts.tsx';

export const BAR = [
  ['comments', t('Comments@margin'), 'comment'],
  ['find', t('Find and replace'), 'search'],
  ['preview', t('Preview'), 'eye'],
  ['speech', t('Speech'), 'wave'],
  ['panel', t('Properties'), 'panel'],
  ['share', t('Share'), 'people'],
] as const satisfies readonly Any[];
export type BarButton = (typeof BAR)[number][0];
