// Cutting a picture down: the whole of it, with a frame around what stays. For
// a picture in the text, one in a gallery, and the cover.

import * as React from 'react';
import { flushSync } from 'react-dom';

import { isWhole, largest, moved, pixelsOf, pulled, SHAPES, WHOLE, type Hold, type Part } from '#core/shared/crop.ts';
import { atWidth, cutOf, cutThere } from '#core/shared/pictures.ts';
import { t } from '#core/shared/words.ts';
import { cutPicture, pictureUrl, sizeThere, type Cut } from './sync/files.ts';
import { Button, Dialog, say } from './ui/ui.tsx';
import { Segments } from './ui/Segments.tsx';

const HOLDS: Hold[] = ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw'];
/** In pixels of the screen: what a finger can still take hold of. */
const LEAST = 40;
/** One that moves would stand still, and a drawing would turn into dots. */
export const canCrop = (src: string) => Boolean(src) && !/\.(?:gif|svg)(?:[?#]|$)/iu.test(src);

export function Crop({ src, keep, onCut, onClose }: {
  src: string;
  /** Where the new one goes. Straight to the server when left out. */
  keep?: (picture: Blob) => Promise<string>;
  onCut: (cut: Cut) => void;
  onClose: () => void;
}) {
  // What Unsplash cuts can be had back whole.
  const all = cutThere(src, null);
  const url = all ? atWidth(all, 1600) : pictureUrl(src);
  const [size, setSize] = React.useState<{ w: number; h: number } | null>(null);
  const [bad, setBad] = React.useState(!url);
  const [part, setPart] = React.useState<Part>(WHOLE);
  const [shape, setShape] = React.useState<string>('free');
  const [tall, setTall] = React.useState(false);
  const [held, setHeld] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const picture = React.useRef<HTMLDivElement>(null);
  const frame = React.useRef<HTMLDivElement>(null);

  const whole = size ? size.w / size.h : 1;
  const ratio = (id: string, up: boolean) => {
    if (id === 'free') return null;
    const [a, b] = id.split(':').map(Number) as [number, number];
    return up ? b / a : a / b;
  };
  const wanted = ratio(shape, tall);
  const choose = (id: string, up: boolean) => {
    setShape(id);
    setTall(up);
    const next = ratio(id, up);
    if (next) setPart((now) => largest(next, whole, { x: now.x + now.w / 2, y: now.y + now.h / 2 }));
  };

  const hold = (how: Hold | 'move') => (event: React.PointerEvent) => {
    if (event.button !== 0 || busy) return;
    event.preventDefault();
    event.stopPropagation();
    frame.current!.focus({ preventScroll: true });
    const box = picture.current!.getBoundingClientRect();
    const [x, y, from] = [event.clientX, event.clientY, part];
    const least = { w: Math.min(1, LEAST / box.width), h: Math.min(1, LEAST / box.height) };
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    setHeld(true);
    const go = (next: Event) => {
      const { clientX, clientY, shiftKey } = next as PointerEvent;
      const [dx, dy] = [(clientX - x) / box.width, (clientY - y) / box.height];
      setPart(how === 'move' ? moved(from, dx, dy) : pulled(from, how, dx, dy, { shape: wanted ?? (shiftKey ? (from.w * whole) / from.h : null), whole, least }));
    };
    const stop = () => {
      setHeld(false);
      target.removeEventListener('pointermove', go);
      target.removeEventListener('lostpointercapture', stop);
    };
    target.addEventListener('pointermove', go);
    target.addEventListener('lostpointercapture', stop);
  };

  const pixels = size && pixelsOf(part, size.w, size.h);
  const same = isWhole(part) && !cutOf(src);
  const done = async () => {
    if (!pixels || busy) return;
    if (same) { onClose(); return; }
    setBusy(true);
    try {
      const cut = await cutPicture(src, isWhole(part) ? null : pixels, size, keep);
      // Gone first, so that the text has the focus back.
      flushSync(onClose);
      onCut(cut);
    } catch (error) {
      setBusy(false);
      say(error instanceof Error && error.name === 'Said' ? error.message : t('This picture cannot be cropped'), { bad: true });
    }
  };

  const at = (n: number) => `${n * 100}%`;
  const place = { left: at(part.x), top: at(part.y), width: at(part.w), height: at(part.h) };
  const ready = Boolean(size);
  React.useEffect(() => { if (ready) frame.current?.focus({ preventScroll: true }); }, [ready]);
  return (
    <Dialog label={t('Crop')} className="dialog-crop" onClose={onClose}>
      <div className="crop-stage" data-held={held || undefined} style={size ? { '--whole': whole } as React.CSSProperties : undefined}>
        {bad || !url ? <p>{t('The picture will not open')}</p> : (
          <div ref={picture} className="crop-picture" data-ready={size ? '' : undefined}>
            <img
              src={url}
              alt=""
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => setBad(true)}
              onLoad={({ currentTarget: { naturalWidth: w, naturalHeight: h } }) => {
                if (!all) { setSize({ w, h }); return; }
                // Shown smaller than it is, and cut in the pixels it has.
                void sizeThere(src).then((real) => {
                  const now = cutOf(src);
                  if (now) setPart({ x: now.x / real.w, y: now.y / real.h, w: now.w / real.w, h: now.h / real.h });
                  setSize(real);
                }, () => setBad(true));
              }}
            />
            {size && <div className="crop-dim"><span style={place} /></div>}
            {size && (
              <div
                ref={frame}
                className="crop-frame"
                tabIndex={0}
                role="group"
                aria-label={t('What stays')}
                style={place}
                onPointerDown={hold('move')}
                onDoubleClick={() => void done()}
                onKeyDown={(event) => {
                  const step = event.shiftKey ? 0.05 : 0.01;
                  const way = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
                  if (way) setPart(moved(part, way[0]!, way[1]!));
                  else if (event.key === 'Enter') void done();
                  else return;
                  event.preventDefault();
                }}
              >
                {HOLDS.map((how) => <i key={how} data-hold={how} onPointerDown={hold(how)} />)}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="crop-foot">
        <Segments
          label={t('Shape')}
          value={shape}
          options={[['free', t('Free')], ...SHAPES.map((id) => [id, tall ? id.split(':').reverse().join(':') : id] as const)]}
          onChange={(id) => choose(id, tall)}
        />
        <Button icon="turn" label={tall ? t('Landscape') : t('Portrait')} disabled={shape === 'free' || shape === '1:1'} aria-pressed={tall} onClick={() => choose(shape, !tall)} />
        <span className="crop-size">{pixels ? `${pixels.w} × ${pixels.h}` : ''}</span>
        <Button kind="plain" onClick={onClose}>{t('Cancel')}</Button>
        <Button kind="main" disabled={!size || busy} aria-busy={busy || undefined} onClick={() => void done()}>{t('Crop')}</Button>
      </div>
    </Dialog>
  );
}
