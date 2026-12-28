// The mark as the thing it is taken from: a round stone with a well of water,
// seen from above. Ink spreads in the water, more of it with every answer; a
// window lies on it, and it rains a little. The door of the app (Login.tsx).

import * as React from 'react';

import { Logo } from '../Marks.tsx';
import day from './stone/day-1280.avif';
import night from './stone/night-1280.avif';
import { pour, wants } from './water.ts';

export { FILLS } from './water.ts';

/** `ink`: how dark the water is to get, 0 to 1; a drop falls whenever that changes. `mark`: turn into the flat logo. */
export function Stone({ ink, mark }: { ink: number; mark: boolean }) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const [none, setNone] = React.useState(false);
  const wanted = React.useRef(wants(ink, mark));
  React.useEffect(() => { wanted.current.ink = ink; wanted.current.fell = wanted.current.clock(); }, [ink]);
  React.useEffect(() => { wanted.current.mark = mark; if (mark) wanted.current.turned = performance.now(); }, [mark]);
  React.useEffect(() => {
    const poured = pour(canvas.current!, wanted.current, { stone: (dark) => (dark ? night : day), begins: () => { canvas.current?.setAttribute('data-lies', ''); } });
    if (!poured) return setNone(true);
    return poured.stop;
  }, []);

  if (none) return <div className="stone stone-flat"><Logo of={{ logo: '', logoInk: false }} size={220} /></div>;
  return <canvas ref={canvas} className="stone" aria-hidden="true" />;
}
