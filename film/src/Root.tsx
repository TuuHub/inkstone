import { Composition } from 'remotion';

import { Film } from './Film.tsx';
import { T } from './lib.ts';

export function Root() {
  const both = { component: Film, width: 1920, height: 1080, fps: T.fps, durationInFrames: T.length * T.fps };
  return (
    <>
      <Composition id="Film" defaultProps={{ night: true }} {...both} />
      <Composition id="FilmByDay" defaultProps={{ night: false }} {...both} />
    </>
  );
}
