// Where a preview is not in the look of the site it is for, though posts are out
// there: nobody sees that by themselves, so whoever sets up the site is told.

import { useQuery } from '@tanstack/react-query';

import type { Space } from '#core/shared/model.ts';
import { placesOf } from '#core/shared/says.ts';
import { tellIn } from '#core/shared/words.ts';
import { ask } from './answers.ts';
import { toldIn } from './docs.ts';
import { openDoc } from './Docs.tsx';
import { allows, useWorld } from './library.tsx';

/** The address of a post that could not be read. */
export function useUnlike(space: Space | undefined): string | null {
  const world = useWorld();
  const asks = space?.kind === 'site' && !placesOf(space).draft && allows(world, 'manage', 'all');
  const { data } = useQuery({ ...ask.look(space?.id ?? ''), enabled: asks });
  return asks && data?.by === 'reader' && data.why !== 'new' ? data.url : null;
}

export const tellUnlike = (): void => openDoc('sites', tellIn(toldIn)('When the preview is not like your site'));
