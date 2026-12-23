// What is said when writing is not as safe as it should be.

import { t } from '#core/shared/words.ts';
import type { Trouble } from './sync/sync.ts';

export const TROUBLE: Record<Trouble, () => string> = {
  unkept: () => t('This browser cannot save. Keep this page open'),
  stuck: () => t('The server cannot save. Your writing is safe in this browser'),
  old: () => t('Another tab has a newer version. Go online to load it'),
};
