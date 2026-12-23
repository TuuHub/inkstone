import * as React from 'react';

import type { Post, PostFields } from '../shared/model.ts';
import { atWidth, isUnsplash, UNSPLASH_HOME } from '../shared/pictures.ts';
import { t } from '../shared/words.ts';
import { api } from './api.ts';
import { canCrop, Crop } from './Crop.tsx';
import { Alt } from './editor/cards/parts.tsx';
import { useWorld } from './library.tsx';
import { Pictures } from './Pictures.tsx';
import { Area } from './parts.tsx';
import { keepPicture, whyNotSent } from './sync/files.ts';
import { Button, say } from './ui/ui.tsx';
import { Img } from './ui/Img.tsx';

export const NO_COVER: Partial<PostFields> = { shareImage: '', shareImageAlt: '', shareImageCaption: '', shareImageBy: null };

export function CoverPicker({ post, onClose }: { post: Post; onClose: () => void }) {
  const { sync } = useWorld();
  const set = (fields: Partial<PostFields>) => sync.update('post', post.id, { ...NO_COVER, ...fields });
  return (
    <Pictures
      label={t('Choose a cover')}
      onClose={onClose}
      onAddress={({ src, alt = '' }) => set({ shareImage: src, shareImageAlt: alt })}
      onPhoto={(photo) => {
        set({ shareImage: photo.src, shareImageAlt: photo.alt, shareImageBy: photo.by });
        void api.usePhoto(photo.src).catch(() => undefined);
      }}
      onFiles={([file]) => {
        say(t('Uploading'));
        keepPicture(file!).then((shareImage) => set({ shareImage }), (error: unknown) => say(whyNotSent(error), { bad: true }));
      }}
    />
  );
}

/** On top of the page, the way most sites show it. */
export function Cover({ post, fixed, onChange, onDown }: { post: Post; fixed: boolean; onChange: () => void; onDown: () => void }) {
  const { sync } = useWorld();
  const [bad, setBad] = React.useState<string | null>(null);
  const [cropping, setCropping] = React.useState(false);
  const { shareImage: src, shareImageBy: by } = post;
  if (!src) return null;
  return (
    <figure className="cover">
      {bad === src
        ? <p className="cover-bad" title={src}>{t('The cover will not open')}</p>
        : <Img src={atWidth(src, 1600)} alt={post.shareImageAlt} referrerPolicy="no-referrer" onError={() => setBad(src)} />}
      {!fixed && <div className="ed-tools">
        <Alt value={post.shareImageAlt} onSave={(shareImageAlt) => sync.update('post', post.id, { shareImageAlt })} />
        {canCrop(src) && bad !== src && <Button icon="crop" label={t('Crop')} onClick={() => setCropping(true)} />}
        <Button icon="swap" label={t('Replace')} onClick={onChange} />
        <Button icon="close" label={t('Remove')} onClick={() => sync.update('post', post.id, NO_COVER)} />
      </div>}
      {cropping && <Crop src={src} onClose={() => setCropping(false)} onCut={(cut) => { sync.update('post', post.id, { shareImage: cut.src }); say(t('Cropped'), { action: { label: t('Undo'), run: () => sync.update('post', post.id, { shareImage: src }) } }); }} />}
      <figcaption className="ed-caption">
        <Area label={t('Cover caption')} fixed={fixed} placeholder={fixed ? '' : t('Add a caption')} value={post.shareImageCaption} onChange={(shareImageCaption) => sync.update('post', post.id, { shareImageCaption })} onDown={onDown} />
        {by && <span>{by.url ? <a href={by.url} target="_blank" rel="noreferrer">{by.name}</a> : by.name}{isUnsplash(by.url) && <> / <a href={UNSPLASH_HOME} target="_blank" rel="noreferrer">Unsplash</a></>}</span>}
      </figcaption>
    </figure>
  );
}
