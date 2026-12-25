// What somebody looks like, and the way to another face: press it and five come
// out of it in an arc, with a button in its place that deals five more. The last
// in the arc takes a picture of one's own, which can be dropped on the face as
// well. The faces and how the fan is pressed are of @bunizao/blocks.

import { dealStyles, drawFace, newFaces } from '@bunizao/blocks/face';
import { wireFacePicker } from '@bunizao/blocks/face-picker';
import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { iconMarkup } from '#ui/icons.tsx';
import { drawnAt, drawnIn, lookOf } from '#core/shared/face/address.ts';
import { isPicture, keepFace, PICTURES, pictureUrl, whyNotSent } from '../sync/files.ts';
import { say } from '../ui/ui.tsx';

const Drawn = React.memo(function Drawn({ face, size }: { face: number; size: number }) {
  return <span className="face drawn-face" style={{ width: size, height: size, '--face-size': `${size}px` } as React.CSSProperties} aria-hidden="true" dangerouslySetInnerHTML={{ __html: drawFace(face) }} />;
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
  const own = React.useRef<HTMLButtonElement>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const take = (file: File | undefined) => {
    if (!files || busy || !file || !isPicture(file)) return;
    setBusy(true);
    keepFace(file).then(onChange, (error: unknown) => say(whyNotSent(error), { bad: true })).finally(() => setBusy(false));
  };

  const now = React.useRef({ look, onChange });
  React.useLayoutEffect(() => { now.current = { look, onChange }; });
  React.useEffect(() => wireFacePicker(own.current!, {
    labels: { group: t('Choose a face'), option: (n) => t('Face {n}', { n }), more: t('More faces') },
    moreIcon: iconMarkup('again'),
    // What is drawn anew is unlike this one. A picture has no number of its own.
    batch: (turn) => {
      const face = drawnIn(now.current.look) ?? drawnIn(lookOf(now.current.look))!;
      return dealStyles(newFaces(5, [face]), face + turn);
    },
    choose: (face) => now.current.onChange(drawnAt(face)),
    extra: files ? { label: t('Your own picture'), icon: iconMarkup('image'), act: () => input.current!.click(), attributes: { 'data-tip': t('Your own picture') } } : undefined,
  }), [files]);

  return (
    <>
      <button ref={own} type="button" className="face-own face-choose" style={{ width: size, height: size }} aria-label={t('Choose a face')} data-tip={t('Choose a face')} aria-busy={busy || undefined}
        onDragOver={(event) => { if (files) event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); take(event.dataTransfer.files[0]); }}>
        <Portrait key={look} look={look} size={size} />
      </button>
      {files && <input ref={input} type="file" accept={PICTURES} hidden onChange={(event) => { take(event.target.files?.[0]); event.target.value = ''; }} />}
    </>
  );
}
