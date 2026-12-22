import * as React from 'react';

import type { Post, PostFields } from '../shared/model.ts';
import { atWidth, isUnsplash, UNSPLASH_HOME } from '../shared/pictures.ts';
import { api } from './api.ts';
import { useWorld } from './library.tsx';
import { Pictures } from './Pictures.tsx';
import { keepPicture } from './sync/files.ts';
import { Button, say } from './ui/ui.tsx';

export const NO_COVER: Partial<PostFields> = { shareImage: '', shareImageAlt: '', shareImageBy: null };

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
        say('正在上传封面');
        keepPicture(file!).then((shareImage) => set({ shareImage }), () => say('这张图没传上去，换一张或等一下再试', { bad: true }));
      }}
    />
  );
}

/** On top of the page, the way most sites show it. */
export function Cover({ post, onChange }: { post: Post; onChange: () => void }) {
  const { sync } = useWorld();
  const [bad, setBad] = React.useState<string | null>(null);
  const { shareImage: src, shareImageBy: by } = post;
  if (!src) return null;
  return (
    <figure className="cover">
      {bad === src
        ? <p className="cover-bad">封面打不开：{src}</p>
        : <img src={atWidth(src, 1600)} alt={post.shareImageAlt} referrerPolicy="no-referrer" onError={() => setBad(src)} />}
      <div className="cover-tools">
        <Button onClick={onChange}>换一张</Button>
        <Button onClick={() => sync.update('post', post.id, NO_COVER)}>去掉</Button>
      </div>
      {by && <figcaption>摄影：{by.url ? <a href={by.url} target="_blank" rel="noreferrer">{by.name}</a> : by.name}{isUnsplash(by.url) && <> / <a href={UNSPLASH_HOME} target="_blank" rel="noreferrer">Unsplash</a></>}</figcaption>}
    </figure>
  );
}
