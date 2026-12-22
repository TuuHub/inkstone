import * as React from 'react';

import type { Post, PostFields } from '../shared/model.ts';
import { atWidth, isUnsplash, UNSPLASH_HOME } from '../shared/pictures.ts';
import { api } from './api.ts';
import { Alt } from './editor/cards/parts.tsx';
import { useWorld } from './library.tsx';
import { Pictures } from './Pictures.tsx';
import { Area } from './parts.tsx';
import { keepPicture } from './sync/files.ts';
import { Button, say } from './ui/ui.tsx';

export const NO_COVER: Partial<PostFields> = { shareImage: '', shareImageAlt: '', shareImageCaption: '', shareImageBy: null };

export function CoverPicker({ post, onClose }: { post: Post; onClose: () => void }) {
  const { sync } = useWorld();
  const set = (fields: Partial<PostFields>) => sync.update('post', post.id, { ...NO_COVER, ...fields });
  return (
    <Pictures
      label="选封面"
      onClose={onClose}
      onAddress={({ src }) => set({ shareImage: src })}
      onPhoto={(photo) => {
        set({ shareImage: photo.src, shareImageAlt: photo.alt, shareImageBy: photo.by });
        void api.usePhoto(photo.src).catch(() => undefined);
      }}
      onFiles={([file]) => {
        say('正在上传');
        keepPicture(file!).then((shareImage) => set({ shareImage }), () => say('上传失败，再试一次', { bad: true }));
      }}
    />
  );
}

/** On top of the page, the way most sites show it. */
export function Cover({ post, onChange, onDown }: { post: Post; onChange: () => void; onDown: () => void }) {
  const { sync } = useWorld();
  const [bad, setBad] = React.useState<string | null>(null);
  const { shareImage: src, shareImageBy: by } = post;
  if (!src) return null;
  return (
    <figure className="cover">
      {bad === src
        ? <p className="cover-bad" title={src}>封面打不开</p>
        : <img src={atWidth(src, 1600)} alt={post.shareImageAlt} referrerPolicy="no-referrer" onError={() => setBad(src)} />}
      <div className="ed-tools">
        <Alt value={post.shareImageAlt} onSave={(shareImageAlt) => sync.update('post', post.id, { shareImageAlt })} />
        <Button icon="swap" label="更换" onClick={onChange} />
        <Button icon="close" label="移除" onClick={() => sync.update('post', post.id, NO_COVER)} />
      </div>
      <figcaption className="ed-caption">
        <Area label="封面图注" placeholder="写图注" value={post.shareImageCaption} onChange={(shareImageCaption) => sync.update('post', post.id, { shareImageCaption })} onDown={onDown} />
        {by && <span>{by.url ? <a href={by.url} target="_blank" rel="noreferrer">{by.name}</a> : by.name}{isUnsplash(by.url) && <> / <a href={UNSPLASH_HOME} target="_blank" rel="noreferrer">Unsplash</a></>}</span>}
      </figcaption>
    </figure>
  );
}
