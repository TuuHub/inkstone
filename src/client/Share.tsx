import * as React from 'react';

import { below, type Post } from '../shared/model.ts';
import { t } from '../shared/words.ts';
import { api } from './api.ts';
import { Ask } from './Docs.tsx';
import { usePosts, useWorld } from './library.tsx';
import { Button, Pop, say, Switch } from './ui/ui.tsx';

/** Hands a note to whoever has its link, until it is taken back. */
export function Share({ post }: { post: Post }) {
  const { library } = useWorld();
  const posts = usePosts();
  const { shared } = post;
  const [busy, setBusy] = React.useState(false);
  const set = (open: boolean, remarks?: boolean) => {
    if (busy) return;
    setBusy(true);
    api.share(post.id, { open, remarks }).catch(() => say(t('That did not work, try again'), { bad: true })).finally(() => setBusy(false));
  };
  const address = shared && `${library.origin}/n/${shared.key}`;
  return (
    <Pop label={t('Share')} placement="bottom-end" className="lend" button={(props) => <Button aria-pressed={Boolean(shared)} {...props}>{shared ? t('Shared') : t('Share')}</Button>}>
      {(close) => (
        <>
          <div className="lend-row"><span className="lend-what">{t('Anyone with the link can read it')}<Ask of="notes" at={t('Share a note')} onOpen={close} /></span><Switch label={t('Anyone with the link can read it')} on={Boolean(shared)} onChange={(on) => set(on)} /></div>
          {address && (
            <>
              <div className="lend-link">
                <code>{address.replace(/^https?:\/\//u, '')}</code>
                <Button onClick={() => void navigator.clipboard.writeText(address).then(() => say(t('Copied')))}>{t('Copy')}</Button>
              </div>
              <div className="lend-row"><span>{t('They can comment')}</span><Switch label={t('They can comment')} on={shared.remarks} onChange={(on) => set(true, on)} /></div>
              {below(posts, post.id).length > 0 && <p>{t('Notes under it are not included')}</p>}
            </>
          )}
        </>
      )}
    </Pop>
  );
}
