import { Composition } from 'remotion';

import { Film } from './Film.tsx';
import { T } from './lib.ts';

export function Root() {
  return <Composition id="Film" component={Film} width={1920} height={1080} fps={T.fps} durationInFrames={T.length * T.fps} />;
}
