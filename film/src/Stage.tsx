// What is behind everything, as the pages of Linear and Vercel have it: near black, a ruled
// field of hairlines with a cross where the main ones meet, and a little light from above.

import { AbsoluteFill } from 'remotion';

import type { Camera } from './camera.ts';
import { along } from './lib.ts';

const CROSSES = [240, 1680].flatMap((x) => [320, 960].map((y) => [x, y] as const));

export function Stage({ t, camera }: { t: number; camera: Camera }) {
  const there = along(t, 0.6, 2.4);
  const [gx, gy] = [(-camera.x * camera.z * 0.05) % 120, (-camera.y * camera.z * 0.05) % 120];
  return (
    <AbsoluteFill style={{ background: 'var(--stage)' }}>
      <AbsoluteFill style={{ opacity: there, background: 'radial-gradient(1100px 620px at 960px -80px, light-dark(#fff, rgb(255 255 255 / 0.085)), transparent 70%)' }} />
      <AbsoluteFill style={{
        opacity: there,
        backgroundImage: 'linear-gradient(light-dark(rgb(0 0 0 / 0.052), rgb(255 255 255 / 0.042)) 1px, transparent 1px), linear-gradient(90deg, light-dark(rgb(0 0 0 / 0.052), rgb(255 255 255 / 0.042)) 1px, transparent 1px)',
        backgroundSize: '120px 120px',
        backgroundPosition: `${gx}px ${gy}px`,
        maskImage: 'radial-gradient(75% 72% at 50% 44%, #000 25%, transparent)',
      }}
      />
      <svg width="1920" height="1080" style={{ position: 'absolute', inset: 0, opacity: there, stroke: 'light-dark(rgb(0 0 0 / 0.08), rgb(255 255 255 / 0.09))' }} strokeWidth="1">
        {[240, 1680].map((x) => <path key={x} d={`M${x + 0.5} 0V1080`} />)}
        {[320, 960].map((y) => <path key={y} d={`M0 ${y + 0.5}H1920`} />)}
        {CROSSES.map(([x, y]) => <path key={`${x} ${y}`} d={`M${x - 9} ${y + 0.5}h19M${x + 0.5} ${y - 9}v19`} style={{ stroke: 'light-dark(rgb(0 0 0 / 0.34), rgb(255 255 255 / 0.42))' }} />)}
      </svg>
    </AbsoluteFill>
  );
}
