// What somebody looks like, and the way to another face: press it and five come
// out of it in an arc to its right (or left, where the window ends), with a
// button in its place that deals five more. The last in the arc takes a picture
// of one's own, which can be dropped on the face as well.
//
// It opens on the press and not on the release, so one can slide onto a face
// and let go there, or tap twice. What is done with a pointer is done as it
// lifts: the click that comes after a tap would land on what has opened under
// it. A click with no press before it is from the keyboard.

import * as React from 'react';
import { createPortal } from 'react-dom';

import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { drawFace, offerFaces } from '#core/shared/face/draw.ts';
import { drawnAt, drawnIn, lookOf } from '#core/shared/face/address.ts';
import { isPicture, keepFace, PICTURES, pictureUrl, whyNotSent } from '../sync/files.ts';
import { say } from '../ui/ui.tsx';

const RADIUS = 96;
const ANGLES = [-75, -45, -15, 15, 45];
const FILE_ANGLE = 75;
/** Further than this and a press is a slide. */
const SLIDE = 8;
const FOLDS_MS = 140;
const LEAVES_MS = 220;

const spotAt = (angle: number, side: number, index: number) => ({
  '--x': `${Math.round(Math.cos(angle * Math.PI / 180) * RADIUS) * side}px`, '--y': `${Math.round(Math.sin(angle * Math.PI / 180) * RADIUS)}px`, '--i': index + 1,
} as React.CSSProperties);

const Drawn = React.memo(function Drawn({ face, size }: { face: number; size?: number }) {
  return <span className="face face-drawn" style={size ? { width: size, height: size, '--face': `${size}px` } as React.CSSProperties : undefined} aria-hidden="true" dangerouslySetInnerHTML={{ __html: drawFace(face) }} />;
});

/** A face by its address, see shared/face/address.ts. */
export function Portrait({ look, size = 20 }: { look: string | undefined; size?: number }) {
  const [bad, setBad] = React.useState<string | null>(null);
  const at = look ?? '';
  const drawn = drawnIn(at);
  if (drawn !== null || !at || at === bad) return <Drawn face={drawn ?? drawnIn(lookOf(at))!} size={size} />;
  return <img className="face" src={pictureUrl(at) ?? undefined} width={size} height={size} alt="" draggable={false} referrerPolicy="no-referrer" onError={() => setBad(at)} />;
}

/** `files`: whether a picture can be sent from here. */
export function FacePicker({ look, size = 46, files = true, onChange }: { look: string; size?: number; files?: boolean; onChange: (look: string) => void }) {
  const [busy, setBusy] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const take = (file: File | undefined) => {
    if (!files || busy || !file || !isPicture(file)) return;
    setBusy(true);
    keepFace(file).then(onChange, (error: unknown) => say(whyNotSent(error), { bad: true })).finally(() => setBusy(false));
  };
  // What is drawn anew is unlike this one. A picture has no number of its own.
  const face = drawnIn(look) ?? drawnIn(lookOf(look))!;
  const [out, setOut] = React.useState<'no' | 'yes' | 'leaving'>('no');
  const [spot, setSpot] = React.useState({ x: 0, y: 0 });
  const [turn, setTurn] = React.useState(0);
  // To the left where there is no room on the right: their arc, half of one, and a little air.
  const side = spot.x + RADIUS + 30 > document.documentElement.clientWidth ? -1 : 1;
  const [folded, setFolded] = React.useState(true);
  const [offer, setOffer] = React.useState<number[]>([]);
  const own = React.useRef<HTMLButtonElement>(null);
  const fan = React.useRef<HTMLDivElement>(null);
  const press = React.useRef<{ x: number; y: number; slid: boolean; opened: boolean } | null>(null);
  const pointed = React.useRef(false);

  const place = React.useCallback(() => {
    const { left, top, width, height } = own.current!.getBoundingClientRect();
    const [x, y] = [left + width / 2, top + height / 2];
    setSpot((now) => (now.x === x && now.y === y ? now : { x, y }));
  }, []);
  const open = () => { place(); setTurn(0); setOffer(offerFaces(ANGLES.length, face, face)); setFolded(true); setOut('yes'); };
  const close = React.useCallback((back = true) => {
    setFolded(true);
    setOut((now) => (now === 'yes' ? 'leaving' : now));
    if (back && fan.current?.contains(document.activeElement)) own.current?.focus({ preventScroll: true });
  }, []);
  const more = () => {
    setTurn(turn + 1);
    setFolded(true);
    window.setTimeout(() => { setOffer(offerFaces(ANGLES.length, face, face + turn + 1)); setFolded(false); }, FOLDS_MS);
  };
  const act = (on: Element | null | undefined) => {
    const button = on?.closest<HTMLElement>('[data-at]');
    if (!button || !fan.current?.contains(button)) return;
    if (button.dataset.at === 'more') return more();
    if (button.dataset.at === 'file') input.current!.click();
    else onChange(drawnAt(offer[Number(button.dataset.at)]!));
    close();
  };

  React.useLayoutEffect(() => {
    if (out !== 'yes') return undefined;
    // Above everything, an open dialog too.
    fan.current!.showPopover?.();
    // Laid out folded once, or there is nothing for them to come out of.
    void fan.current!.offsetWidth;
    setFolded(false);
    const outside = (event: PointerEvent) => { if (!fan.current?.contains(event.target as Node) && !own.current?.contains(event.target as Node)) close(false); };
    // It goes where the face goes. A keyboard that leaves makes room for more over it, which is neither a scroll nor a resize.
    let frame = 0;
    const follow = () => { place(); frame = requestAnimationFrame(follow); };
    follow();
    document.addEventListener('pointerdown', outside, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', outside, true);
    };
  }, [out === 'yes', place, close]);
  React.useEffect(() => {
    if (out !== 'leaving') return undefined;
    const timer = window.setTimeout(() => setOut('no'), LEAVES_MS);
    return () => window.clearTimeout(timer);
  }, [out]);

  const pointer = {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      const opened = event.currentTarget === own.current && out !== 'yes';
      press.current = { x: event.clientX, y: event.clientY, slid: false, opened };
      if (opened) open();
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    onPointerMove: ({ clientX: x, clientY: y }: React.PointerEvent) => { if (press.current && Math.hypot(x - press.current.x, y - press.current.y) > SLIDE) press.current.slid = true; },
    onPointerUp: ({ clientX: x, clientY: y }: React.PointerEvent) => {
      const now = press.current;
      press.current = null;
      pointed.current = true;
      // The tap that opens it ends where the button for more has come up.
      if (now && (!now.opened || now.slid)) act(document.elementFromPoint(x, y));
    },
    onPointerCancel: () => { press.current = null; },
    onClick: (event: React.MouseEvent) => {
      if (pointed.current && event.detail > 0) { pointed.current = false; return; }
      pointed.current = false;
      if (own.current!.contains(event.target as Node)) {
        if (out === 'yes') return close();
        open();
        window.requestAnimationFrame(() => fan.current?.querySelector<HTMLElement>('[data-at="0"]')?.focus({ preventScroll: true }));
      } else act(event.target as Element);
    },
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); return close(); }
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const all = [...fan.current!.querySelectorAll<HTMLElement>('[data-at]')];
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]!.focus({ preventScroll: true });
  };

  return (
    <>
      <button ref={own} type="button" className="face-own" style={{ width: size, height: size }} aria-label={t('Choose a face')} data-tip={t('Choose a face')} aria-busy={busy || undefined}
        onDragOver={(event) => { if (files) event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); take(event.dataTransfer.files[0]); }}
        aria-expanded={out === 'yes'} onKeyDown={out === 'yes' ? onKeyDown : undefined} {...pointer}>
        <Portrait key={look} look={look} size={size} />
      </button>
      {files && <input ref={input} type="file" accept={PICTURES} hidden onChange={(event) => { take(event.target.files?.[0]); event.target.value = ''; }} />}
      {out !== 'no' && createPortal(
        <div
          ref={fan} popover="manual" role="group" className="face-fan" aria-label={t('Choose a face')} data-out={(out === 'yes') || undefined} data-left={side < 0 || undefined}
          style={{ left: spot.x, top: spot.y }} inert={out === 'leaving'} onKeyDown={onKeyDown}
          onBlur={({ relatedTarget }) => { if (relatedTarget && !fan.current?.contains(relatedTarget) && relatedTarget !== own.current) close(false); }}
        >
          {ANGLES.map((angle, index) => (
            <button
              key={angle} type="button" data-at={index} aria-label={t('Face {n}', { n: index + 1 })} data-folded={folded || undefined}
              style={spotAt(angle, side, index)}
              {...pointer}
            >
              <Drawn face={offer[index]!} size={44} />
            </button>
          ))}
          {files && <button type="button" data-at="file" aria-label={t('Your own picture')} data-tip={t('Your own picture')} data-folded={folded || undefined} style={spotAt(FILE_ANGLE, side, ANGLES.length)} {...pointer}><Icon name="image" /></button>}
          <button type="button" data-at="more" aria-label={t('More faces')} style={{ '--turn': turn } as React.CSSProperties} {...pointer}><Icon name="again" /></button>
        </div>,
        own.current?.closest('dialog') ?? document.body,
      )}
    </>
  );
}
