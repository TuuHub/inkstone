// One take. Everything is on one plane from first to last, and only the camera moves.

import { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

import { cameraAt, leanAt, onScreen } from './camera.ts';
import { Cards, drawnIn, Links } from './Cards.tsx';
import './film.css';
import { First } from './First.tsx';
import { along, clamp, T } from './lib.ts';
import { End } from './End.tsx';
import { Drop, Hands, Said, Search, Ways } from './Overlay.tsx';
import { insideBoard, Second } from './Second.tsx';
import { Wash } from './shaders.tsx';
import { inSight, leanStyle } from './sight.ts';
import { Stage } from './Stage.tsx';
import { Night, useNight } from './theme.ts';
import { FIRST, inFirst, inSecond, SECOND } from './world.ts';

const FACES = [
  ['Inter Variable', 'inter-latin-opsz-normal.woff2', 'normal'],
  ['Inter Variable', 'inter-latin-opsz-italic.woff2', 'italic'],
] as const;

function useLetters(): void {
  const [wait] = useState(() => delayRender('letters'));
  useEffect(() => {
    void Promise.all(FACES.map(async ([family, file, style]) => {
      const face = new FontFace(family, `url(${staticFile(file)})`, { style, weight: '100 900' });
      await face.load();
      document.fonts.add(face);
    })).then(() => continueRender(wait));
  }, [wait]);
}

/** A window on the plane, drawn only while some of it can be seen. */
function Window({ t, of, mid, children, camera, lean }: { t: number; of: { x: number; y: number; k: number }; mid: [number, number]; camera: ReturnType<typeof cameraAt>; lean: [number, number]; children: React.ReactNode }) {
  const gone = drawnIn(t, mid);
  const scale = of.k * camera.z * gone.s;
  const [cx, cy] = onScreen(camera, [mid[0] + gone.dx, mid[1] + gone.dy]);
  const [x, y] = [cx - 640 * scale, cy - 400 * scale];
  if (gone.o <= 0 || !inSight(x, y, 1280 * scale, 800 * scale, lean)) return null;
  return <div style={{ position: 'absolute', left: 0, top: 0, width: 1280, height: 800, transformOrigin: '0 0', transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: gone.o }}>{children}</div>;
}

/** The ink that opens where the first drop fell, and is gone by the time the window is there. */
function Bloom({ t, camera }: { t: number; camera: ReturnType<typeof cameraAt> }) {
  const night = useNight();
  const opacity = (night ? 0.36 : 0.2) * along(t, T.drop, T.drop + 0.3) * (1 - along(t, T.title.to - 0.2, T.assemble + 0.4));
  if (opacity <= 0.002) return null;
  const [x, y] = onScreen(camera, inFirst(442, 117));
  return <Wash time={t - T.drop + 0.62} seed={5.2} style={{ left: x - 960, top: y - 540, transform: 'scale(1.5)', opacity }} />;
}

export function Film({ night }: { night: boolean }) {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const t = frame / fps;
  useLetters();
  const camera = cameraAt(t);
  const plane = `translate(${camera.sx - camera.x * camera.z}px, ${camera.sy - camera.y * camera.z}px) scale(${camera.z})`;
  const lean = leanAt(t);
  /** Inside the board, what lies round it is out of sight. */
  const inside = insideBoard(t);

  return (
    <Night.Provider value={night}>
      <AbsoluteFill>
        <Audio src={staticFile('score.wav')} />
        <div className="film" style={{ width: 1920, height: 1080, transform: `scale(${width / 1920})`, transformOrigin: '0 0', colorScheme: night ? 'dark' : 'light' }}>
          <Stage t={t} camera={camera} />
          <Bloom t={t} camera={camera} />
          {/* The world leans as one, so that what is pointed at stays under the pointer. */}
          <div style={{ position: 'absolute', inset: 0, ...leanStyle(lean) }}>
            {t >= T.gather && (
              <div className="plane" style={{ transform: plane, opacity: 1 - inside }}>
                <div style={{ opacity: clamp(2 - camera.z) }}><Links t={t} /></div>
                <Cards t={t} />
              </div>
            )}
            <Window t={t} lean={lean} of={FIRST} mid={inFirst(640, 400)} camera={camera}><First t={t} /></Window>
            {t >= T.gather - 0.1 && (
              <div style={{ opacity: along(t, T.gather + 0.2, T.gather + 1) }}>
                <Window t={t} lean={lean} of={SECOND} mid={inSecond(640, 400)} camera={camera}><Second t={t} /></Window>
              </div>
            )}
          </div>
          <Said t={t} />
          <Ways t={t} />
          {/* A pointer is over all it can point to, the switch of the ways too, and leans with the world. */}
          <div style={{ position: 'absolute', inset: 0, ...leanStyle(lean) }}>
            <Hands t={t} camera={camera} />
          </div>
          <Search t={t} />
          <Drop t={t} camera={camera} />
          <End t={t} />
          {/* The edges fall into the dark, and a fine grain keeps the dark from banding. */}
          <AbsoluteFill style={{ background: 'radial-gradient(125% 100% at 50% 46%, transparent 58%, light-dark(rgb(0 0 0 / 0.04), rgb(0 0 0 / 0.42)))', pointerEvents: 'none' }} />
          <AbsoluteFill style={{ backgroundImage: `url(${staticFile('grain.png')})`, opacity: night ? 0.14 : 0.08, mixBlendMode: 'overlay', pointerEvents: 'none' }} />
        </div>
      </AbsoluteFill>
    </Night.Provider>
  );
}
