// How a text stood before, one version beside the list of them, with what
// each one brought marked in it.

import * as React from 'react';
import * as Y from 'yjs';

import { bodyId, inLang, type Post } from '../shared/model.ts';
import { locale, t } from '../shared/words.ts';
import { api, type VersionInfo } from './api.ts';
import { Writing } from './editor/Writing.tsx';
import { titleOf, useWorld } from './library.tsx';
import { AgentMark } from './Marks.tsx';
import { ago, Button, day, Dialog, say, Switch } from './ui/ui.tsx';
import { useKept } from './theme.ts';

/** Stands for the text as it is, at the head of the versions. */
const NOW = 0;
const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false });

export function History({ post, lang, onClose }: { post: Post; lang: string; onClose: () => void }) {
  const { sync, read } = useWorld();
  const body = bodyId(post, lang);
  const [versions, setVersions] = React.useState<VersionInfo[] | null>(null);
  const [trouble, setTrouble] = React.useState(false);
  const [picked, setPicked] = React.useState<number | null>(null);
  const [shown, setShown] = React.useState<{ id: number; doc: Y.Doc; before: object | null } | null>(null);
  const [changes, setChanges] = useKept('history-changes', true);
  const [scroller, setScroller] = React.useState<HTMLDivElement | null>(null);
  const docs = React.useRef(new Map<number, Promise<Y.Doc>>());
  React.useEffect(() => {
    const now: VersionInfo = { id: NOW, title: inLang(post, 'title', lang), before: 'owner', at: post.updatedAt };
    setPicked(NOW);
    api.versions(body).then((list) => setVersions([now, ...list]), () => { setVersions([now]); setTrouble(true); });
    // As it stood when this was opened.
  }, [body]);

  const now = React.useCallback(async () => {
    const held = sync.open(body);
    await held.ready;
    const state = Y.encodeStateAsUpdate(held.doc);
    held.release();
    return state;
  }, [sync, body]);
  const load = React.useCallback((id: number): Promise<Y.Doc> => {
    let doc = docs.current.get(id);
    if (!doc) {
      doc = (id === NOW ? now() : api.version(id)).then((state) => { const made = new Y.Doc(); Y.applyUpdate(made, state); return made; });
      docs.current.set(id, doc);
    }
    return doc;
  }, [now]);
  React.useEffect(() => {
    if (picked === null || !versions) return;
    let current = true;
    const earlier = versions[versions.findIndex(({ id }) => id === picked) + 1];
    Promise.all([load(picked), earlier ? load(earlier.id) : null]).then(
      ([doc, before]) => { if (current) setShown({ id: picked, doc, before: before && (read(before).toJSON() as object) }); },
      () => { if (current) say(t('This version will not open'), { bad: true }); },
    );
    return () => { current = false; };
  }, [picked, versions, load, read]);

  const version = versions?.find(({ id }) => id === picked);
  const days = Map.groupBy(versions ?? [], ({ at }) => day(at));
  return (
    <Dialog label={t('Version history')} className="dialog-history" onClose={onClose}>
      <div className="history-text">
        <div ref={setScroller} className="scroll page">
          {shown && version && (
            <article className="column version">
              <p className="title" lang={lang}>{version.title || titleOf(post, lang)}</p>
              <Writing key={shown.id} body={`version:${shown.id}`} doc={shown.doc} lang={lang} editable={false} scroller={scroller} before={changes ? shown.before : null} />
            </article>
          )}
        </div>
      </div>
      <aside className="history-list">
        <header><h2>{t('Version history')}</h2><Button icon="close" label={t('Close')} onClick={onClose} /></header>
        <div className="scroll">
          {[...days].map(([name, list]) => (
            <section key={name}>
              <h3>{name}</h3>
              <ul>
                {list.map(({ id, at, before }) => (
                  <li key={id}>
                    <button type="button" aria-pressed={id === picked} title={ago(at)} onClick={() => setPicked(id)}>
                      <time dateTime={at}>{id === NOW ? t('Now') : clock.format(new Date(at))}</time>
                      {before !== 'owner' && <span>{before === 'server' ? t('Before conversion') : <><AgentMark name={before} />{t('Before {name}', { name: before })}</>}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {trouble && <p className="history-none">{t('Offline, not available')}</p>}
        </div>
        {version && versions!.length > 1 && (
          <footer>
            <div><span>{t('Show changes')}</span><Switch label={t('Show changes')} on={changes} onChange={setChanges} /></div>
            {version.id !== NOW && <Button
              kind="main"
              disabled={sync.status === 'offline'}
              onClick={() => { void api.restore(version.id).then(() => say(t('Restored')), () => say(t('That did not work, try again'), { bad: true })); onClose(); }}
            >
              {t('Restore')}
            </Button>}
          </footer>
        )}
      </aside>
    </Dialog>
  );
}
