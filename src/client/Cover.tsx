import * as React from 'react';

import { lineOf, readLine } from '#core/shared/caption.ts';
import type { Post, PostFields } from '#core/shared/model.ts';
import { atWidth } from '#core/shared/pictures.ts';
import { t } from '#core/shared/words.ts';
import { api } from './api.ts';
import { Caption, CaptionField } from './CaptionField.tsx';
import { canCrop, Crop } from './Crop.tsx';
import { Alt } from './editor/cards/parts.tsx';
import { MOST_MS } from './editor/whole.ts';
import { useWorld } from './library.tsx';
import { Pictures } from './Pictures.tsx';
import { keepPicture, whyNotSent } from './sync/files.ts';
import type { Sync } from './sync/sync.ts';
import { Button, say } from './ui/ui.tsx';
import { Img, shapeKnown, shapeOf } from './ui/Img.tsx';
import { undoing } from './undo.ts';

const WIDTH = 1600;
/** Where the page takes it from. */
export const coverAt = ({ shareImage }: { shareImage: string }): string => shareImage && atWidth(shareImage, WIDTH);

const NO_COVER: Partial<PostFields> = { shareImage: '', shareImageAlt: '', shareImageCaption: '', shareImageBy: null };
const coverOf = ({ shareImage, shareImageAlt, shareImageCaption, shareImageBy }: Post) => ({ shareImage, shareImageAlt, shareImageCaption, shareImageBy });

/** Off at once, with a moment to think again. After that it is still in the version history. */
export function removeCover(sync: Sync, post: Post): void {
  const was = coverOf(post);
  sync.update('post', post.id, NO_COVER);
  say(t('Cover removed'), { icon: 'trash', action: undoing(sync, () => sync.update('post', post.id, was)) });
}

export function CoverPicker({ post, onClose }: { post: Post; onClose: () => void }) {
  const { sync } = useWorld();
  const set = async (fields: Partial<PostFields>) => {
    // It goes in as high as it is.
    await Promise.race([shapeKnown(coverAt({ shareImage: fields.shareImage! })), new Promise((done) => { setTimeout(done, MOST_MS); })]);
    // As it is by now: an upload may have taken a while.
    const was = coverOf(sync.posts.find(({ id }) => id === post.id) ?? post);
    sync.update('post', post.id, { ...NO_COVER, ...fields });
    if (was.shareImage && was.shareImage !== fields.shareImage) say(t('Cover replaced'), { action: undoing(sync, () => sync.update('post', post.id, was)) });
  };
  return (
    <Pictures
      label={t('Choose a cover')}
      onClose={onClose}
      onAddress={({ src, alt = '' }) => void set({ shareImage: src, shareImageAlt: alt })}
      onPhoto={(photo) => {
        void set({ shareImage: photo.src, shareImageAlt: photo.alt, shareImageBy: photo.by });
        void api.usePhoto(photo.src).catch(() => undefined);
      }}
      onFiles={([file]) => {
        say(t('Uploading'));
        keepPicture(file!).then((shareImage) => set({ shareImage }), (error: unknown) => say(whyNotSent(error), { bad: true }));
      }}
    />
  );
}

/** The box of the first moment, before a picture has said how large it is: what most covers are drawn at. */
const USUAL = 1200 / 630;

/** How wide it is for its height. Undefined for a moment at first, while the page waits for it; null when it does not say. */
function useShape(src: string): number | null | undefined {
  const [shape, setShape] = React.useState(() => (src ? shapeOf(src) ?? undefined : null));
  React.useLayoutEffect(() => {
    if (!src) return undefined;
    let here = true;
    const timer = window.setTimeout(() => setShape((now) => (now === undefined ? USUAL : now)), MOST_MS);
    void shapeKnown(src).then((found) => { if (here) setShape(found); });
    return () => { here = false; window.clearTimeout(timer); };
  }, [src]);
  return shape;
}

/** The whole picture and never a part of it, whatever its shape. What is cut away is up to whoever chose it. */
export function CoverFigure({ src, children, ref, ...rest }: React.ComponentProps<'figure'> & { src: string }) {
  const shape = useShape(src);
  return <figure {...rest} ref={ref} className="cover" data-waits={shape === undefined || undefined} style={shape ? { '--shape': shape } as React.CSSProperties : undefined}>{children}</figure>;
}

/** On top of the page, the way most sites show it. */
export function Cover({ post, fixed, onChange, onDown }: { post: Post; fixed: boolean; onChange: () => void; onDown: () => void }) {
  const { sync } = useWorld();
  const [bad, setBad] = React.useState<string | null>(null);
  const [cropping, setCropping] = React.useState(false);
  const { shareImage: src, shareImageCaption: caption, shareImageBy: by, lang } = post;
  const line = React.useMemo(() => lineOf({ caption, by }, lang), [caption, by, lang]);
  // Where nothing hovers, what can be done with it comes with a tap on it.
  const box = React.useRef<HTMLElement>(null);
  const [touched, setTouched] = React.useState(false);
  React.useEffect(() => {
    if (!touched) return undefined;
    const away = (event: PointerEvent) => { if (!(event.target instanceof Element && (box.current?.contains(event.target) || event.target.closest('.hang, dialog')))) setTouched(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [touched]);
  if (!src) return null;
  return (
    <CoverFigure ref={box} src={coverAt(post)} data-touched={touched || undefined}>
      {bad === src
        ? <p className="cover-bad" data-tip={src}>{t('Cannot open the cover')}</p>
        : <Img src={coverAt(post)} alt={post.shareImageAlt} referrerPolicy="no-referrer" onError={() => setBad(src)} onClick={() => setTouched(!touched)} />}
      {!fixed && <div className="ed-tools">
        <Alt value={post.shareImageAlt} onSave={(shareImageAlt) => sync.update('post', post.id, { shareImageAlt })} />
        {canCrop(src) && bad !== src && <Button icon="crop" label={t('Crop')} onClick={() => setCropping(true)} />}
        <Button icon="swap" label={t('Replace')} onClick={onChange} />
        <Button icon="close" label={t('Remove')} onClick={() => removeCover(sync, post)} />
      </div>}
      {cropping && <Crop src={src} onClose={() => setCropping(false)} onCut={(cut) => { sync.update('post', post.id, { shareImage: cut.src }); say(t('Cropped'), { action: undoing(sync, () => sync.update('post', post.id, { shareImage: src })) }); }} />}
      {(!fixed || line.length > 0) && (
        <figcaption className="ed-caption" data-empty={line.length ? undefined : ''} data-placeholder={fixed ? undefined : t('Add a caption')}>
          {fixed ? <Caption line={line} /> : (
            <CaptionField
              key={post.id}
              line={line}
              label={t('Cover caption')}
              placeholder={t('Add a caption')}
              onDown={onDown}
              onChange={(next) => { const { caption, by } = readLine(next, post.lang); sync.update('post', post.id, { shareImageCaption: caption, shareImageBy: by }); }}
            />
          )}
        </figcaption>
      )}
    </CoverFigure>
  );
}
