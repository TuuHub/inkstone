// How a text stood before, over the whole window: the text with everything
// marked that one version changed, and the versions beside it.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import * as Y from 'yjs';

import { bodyId, inLang, type Post } from '../shared/model.ts';
import { locale, t } from '../shared/words.ts';
import { answers, ask } from './answers.ts';
import { api, type VersionInfo } from './api.ts';
import { countEdits, findEdits } from './editor/changes.ts';
import { Writing } from './editor/Writing.tsx';
import { allows, isMe, nameOf, titleOf, useWorld } from './library.tsx';
import { ByMark } from './Marks.tsx';
import { ago, Button, day, Dialog, say } from './ui/ui.tsx';

/** Stands for the text as it is, at the head of the versions. */
const NOW = 0;
/** Beyond this many versions, only the ones looked at are counted. */
const COUNTED = 40;
const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false });

type Against = 'earlier' | 'now' | 'none';
interface Text { doc: Y.Doc; node: ProseMirrorNode }
interface Count { added: number; removed: number; edits: number }
interface Shown { id: number; doc: Y.Doc; before: object | null; beforeTitle: string | null; edits: number }

export function History({ post, lang, onClose }: { post: Post; lang: string; onClose: () => void }) {
  const world = useWorld();
  const { sync, read } = world;
  const body = bodyId(post, lang);
  const { data: earlier, isError, isPaused } = useQuery(ask.versions(body));
  const trouble = !earlier && (isError || isPaused);
  // As it stood when this was opened.
  const [first] = React.useState((): VersionInfo => ({ id: NOW, title: inLang(post, 'title', lang), before: world.library.person?.id ?? 'owner', at: post.updatedAt }));
  const versions = React.useMemo(() => (earlier || trouble ? [first, ...earlier ?? []] : null), [first, earlier, trouble]);
  const [picked, setPicked] = React.useState(NOW);
  const [against, setAgainst] = React.useState<Against>('earlier');
  const [shown, setShown] = React.useState<Shown | null>(null);
  const [edit, setEdit] = React.useState(0);
  const [counts, setCounts] = React.useState(new Map<number, Count>());
  const [scroller, setScroller] = React.useState<HTMLDivElement | null>(null);
  const texts = React.useRef(new Map<number, Promise<Text>>());

  const now = React.useCallback(async () => {
    const held = sync.open(body);
    await held.ready;
    const state = Y.encodeStateAsUpdate(held.doc);
    held.release();
    return state;
  }, [sync, body]);
  const load = React.useCallback((id: number): Promise<Text> => {
    let text = texts.current.get(id);
    if (!text) {
      text = (id === NOW ? now() : answers.fetchQuery(ask.version(id))).then((state) => {
        const doc = new Y.Doc();
        Y.applyUpdate(doc, state);
        return { doc, node: read(doc) };
      });
      texts.current.set(id, text);
      // Tried again the next time it is asked for.
      text.catch(() => texts.current.delete(id));
    }
    return text;
  }, [now, read]);

  React.useEffect(() => {
    if (!versions) return;
    let current = true;
    const version = versions.find(({ id }) => id === picked)!;
    // What stands now has nothing to be held against but the version before.
    const base = against === 'none' ? undefined : against === 'now' && picked !== NOW ? versions[0] : versions[versions.indexOf(version) + 1];
    Promise.all([load(picked), base && load(base.id)]).then(
      ([text, before]) => {
        if (!current) return;
        setEdit(0);
        setShown({
          id: picked, doc: text.doc,
          before: before ? before.node.toJSON() as object : null,
          beforeTitle: base && base.title !== version.title ? base.title : null,
          edits: before ? findEdits(before.node, text.node).length : 0,
        });
      },
      () => { if (current) say(t('This version will not open'), { bad: true }); },
    );
    return () => { current = false; };
  }, [picked, versions, against, load]);

  // One after another, so that looking at one never waits for all of them.
  React.useEffect(() => {
    let current = true;
    void (async () => {
      for (const [index, { id }] of (versions ?? []).slice(0, COUNTED).entries()) {
        const earlier = versions![index + 1];
        if (!earlier) return;
        try {
          const [text, before] = await Promise.all([load(id), load(earlier.id)]);
          if (!current) return;
          const edits = findEdits(before.node, text.node);
          setCounts((all) => new Map(all).set(id, { ...countEdits(text.node, edits), edits: edits.length }));
        } catch { /* It says so when it is picked. */ }
        await new Promise((resolve) => setTimeout(resolve));
        if (!current) return;
      }
    })();
    return () => { current = false; };
  }, [versions, load]);

  const version = versions?.find(({ id }) => id === shown?.id);
  const days = Map.groupBy((versions ?? []).map((info, index, all) => ({ ...info, by: all[index + 1]?.before, first: !all[index + 1] })), ({ at }) => day(at));
  const restore = (id: number) => {
    void api.restore(id).then(() => say(t('Restored')), () => say(t('That did not work, try again'), { bad: true }));
    onClose();
  };
  const edits = shown?.edits ?? 0;
  const go = (by: number) => setEdit((edit + by + edits) % edits);

  return (
    <Dialog label={t('Version history')} className="dialog-history" onClose={onClose}>
      <header className="history-top">
        <h2>{t('Version history')}</h2>
        <div className="tabs" role="group" aria-label={t('Compare')}>
          <button type="button" aria-pressed={against === 'earlier' || (against === 'now' && picked === NOW)} onClick={() => setAgainst('earlier')}>{t('vs previous')}</button>
          <button type="button" aria-pressed={against === 'now' && picked !== NOW} disabled={picked === NOW} onClick={() => setAgainst('now')}>{t('vs current')}</button>
          <button type="button" aria-pressed={against === 'none'} onClick={() => setAgainst('none')}>{t('No marks')}</button>
        </div>
        <div>
          {shown?.before && (
            <div className="history-steps">
              {edits > 0 && <Button icon="down" className="history-back" label={t('Previous change')} onClick={() => go(-1)} />}
              <span>{edits > 0 ? `${edit + 1} / ${edits}` : t('No changes')}</span>
              {edits > 0 && <Button icon="down" label={t('Next change')} onClick={() => go(1)} />}
            </div>
          )}
          <Button icon="close" label={t('Close')} onClick={onClose} />
        </div>
      </header>
      <div className="history-text">
        <div ref={setScroller} className="scroll page">
          {shown && version && (
            <article className="column version">
              <p className="title" lang={lang}>
                {shown.beforeTitle && <><del className="ed-cut">{shown.beforeTitle}</del> </>}
                {shown.beforeTitle === null ? version.title || titleOf(post, lang) : <ins className="ed-put">{version.title}</ins>}
              </p>
              <Writing key={shown.id} body={`version:${shown.id}`} doc={shown.doc} lang={lang} space={post.space} editable={false} scroller={scroller} before={shown.before} edit={edit} />
            </article>
          )}
        </div>
      </div>
      <aside className="history-list scroll">
        {[...days].map(([name, list]) => (
          <section key={name}>
            <h3>{name}</h3>
            <ul>
              {list.map(({ id, at, by, first }) => (
                <li key={id}>
                  <button type="button" aria-pressed={id === picked} title={ago(at)} onClick={() => setPicked(id)}>
                    <time dateTime={at}>{id === NOW ? t('Now') : clock.format(new Date(at))}</time>
                    {/* The first of them has nothing to be told apart from. */}
                    {(by || !first) && <span>
                      {by && isMe(world, by) ? <b>{t('Me')}</b> : by === 'server' ? <b>{t('Conversion')}</b> : by === 'merge' ? <b>{t('Merged')}</b> : by && <><ByMark by={by} /><b>{nameOf(world, by)}</b></>}
                      <Counted count={counts.get(id)} />
                    </span>}
                  </button>
                  {id === picked && id !== NOW && allows(world, 'write', post) && <Button kind="plain" disabled={sync.status === 'offline'} onClick={() => restore(id)}>{t('Restore')}</Button>}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {trouble && <p className="history-none">{t('Offline, not available')}</p>}
      </aside>
    </Dialog>
  );
}

function Counted({ count }: { count?: Count }) {
  if (!count) return null;
  const { added, removed, edits } = count;
  if (!added && !removed) return edits ? t('{count} changes', { count: edits }) : t('No changes');
  return <>{added > 0 && <span className="count-added">+{added}</span>}{removed > 0 && <span className="count-removed">−{removed}</span>}</>;
}
