// Where posts live. The sidebar draws one group for each.

import { t } from '../shared/words.ts';
import type { IconName } from './icons.tsx';
import type { Shelf } from './route.ts';

export interface Space {
  id: string;
  name: string;
  icon: IconName;
  /** What stands under its name, in this order. */
  shelves: Exclude<Shelf, 'all'>[];
}

const SITE: Space = { id: 'site', name: t('Posts'), icon: 'posts', shelves: ['waiting', 'drafts', 'published', 'unlisted', 'archived'] };
export const useSpaces = (): Space[] => [SITE];
