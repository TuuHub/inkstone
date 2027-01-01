// One take. Everything is on one plane from first to last, and only the camera moves.

import { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

import { cameraAt, onScreen } from './camera.ts';
import { Cards, drawnIn, Links } from './Cards.tsx';
import './film.css';
import { First } from './First.tsx';
import { along, clamp, T } from './lib.ts';
import { Drop, End, Hands, Said, Search, Ways } from './Overlay.tsx';
import { Second } from './Second.tsx';
import { FIRST, inFirst, inSecond, SECOND } from './world.ts';

const FACES = [
  ['Inter Variable', 'inter-latin-wght-normal.woff2', 'normal'],
  ['Source Serif Film', 'source-serif-4-latin-opsz-normal.woff2', 'normal'],
  ['Source Serif Film', 'source-serif-4-latin-opsz-italic.woff2', 'italic'],
] as const;

function useLetters(): void {
  const [wait] = useState(() => delayRender('letters'));
  useEffect(() => {
    void Promise.all(FACES.map(async ([family, file, style]) => {
      const face = new FontFace(family, `url(${staticFile(file)})`, { style, weight: '200 900' });
      await face.load();
      document.fonts.add(face);
    })).then(() => continueRender(wait));
  }, [wait]);
}

/** A window on the plane, drawn only while some of it can be seen. */
function Window({ t, of, mid, children, camera }: { t: number; of: { x: number; y: number; k: number }; mid: [number, number]; camera: ReturnType<typeof cameraAt>; children: React.ReactNode }) {
  const gone = drawnIn(t, mid);
  const scale = of.k * camera.z * gone.s;
  const [cx, cy] = onScreen(camera, [mid[0] + gone.dx, mid[1] + gone.dy]);
  const [x, y] = [cx - 640 * scale, cy - 400 * scale];
  if (gone.o <= 0 || x > 1920 || y > 1080 || x + 1280 * scale < 0 || y + 800 * scale < 0) return null;
  return <div style={{ position: 'absolute', left: 0, top: 0, width: 1280, height: 800, transformOrigin: '0 0', transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: gone.o }}>{children}</div>;
}

export function Film() {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const t = frame / fps;
  useLetters();
  const camera = cameraAt(t);
  const plane = `translate(${camera.sx - camera.x * camera.z}px, ${camera.sy - camera.y * camera.z}px) scale(${camera.z})`;

  return (
    <AbsoluteFill>
      <Audio src={staticFile('score.wav')} />
      <div className="film" style={{ width: 1920, height: 1080, transform: `scale(${width / 1920})`, transformOrigin: '0 0' }}>
        {t >= T.gather && (
          <div className="plane" style={{ transform: plane }}>
            <div style={{ opacity: clamp(2 - camera.z) }}><Links t={t} /></div>
            <Cards t={t} />
          </div>
        )}
        <Window t={t} of={FIRST} mid={inFirst(640, 400)} camera={camera}><First t={t} /></Window>
        {t >= T.gather - 0.1 && (
          <div style={{ opacity: along(t, T.gather + 0.2, T.gather + 1) }}>
            <Window t={t} of={SECOND} mid={inSecond(640, 400)} camera={camera}><Second t={t} /></Window>
          </div>
        )}
        <Said t={t} />
        <Ways t={t} />
        <Search t={t} />
        <Hands t={t} camera={camera} />
        <Drop t={t} camera={camera} />
        <End t={t} />
        {/* Paper, and light that falls on the middle of it. */}
        <AbsoluteFill style={{ background: 'radial-gradient(120% 95% at 50% 44%, transparent 55%, rgb(70 60 45 / 0.075))', pointerEvents: 'none' }} />
        <AbsoluteFill style={{ backgroundImage: `url(${staticFile('grain.png')})`, opacity: 0.5, mixBlendMode: 'multiply', pointerEvents: 'none' }} />
      </div>
    </AbsoluteFill>
  );
}
