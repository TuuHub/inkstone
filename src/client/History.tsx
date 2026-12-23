// How a text stood before, over the whole window: the text with everything
// marked that one version changed, and the versions beside it.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import * as Y from 'yjs';

import { Caption } from './CaptionField.tsx';
import { lineOf } from '#core/shared/caption.ts';
import { bodyId, inLang, type Credit, type PictureBy, type Post, type PostFields } from '#core/shared/model.ts';
import type { Past } from '#core/shared/past.ts';
import { atWidth } from '#core/shared/pictures.ts';
import { spellsOf, timesOf } from '#core/shared/spells.ts';
import { listed, locale, t } from '#core/shared/words.ts';
import { answers, ask } from './answers.ts';
import { api, type VersionInfo } from './api.ts';
import { countEdits, findEdits } from './editor/changes.ts';
import { Writing } from './editor/Writing.tsx';
import { Icon } from '#ui/icons.tsx';
import { allows, isMe, languageName, nameOf, titleOf, useWorld, type World } from './library.tsx';
import { ByMark } from './Marks.tsx';
import { FIELD_NAMES } from './parts.tsx';
import { Img } from './ui/Img.tsx';
import { ago, Button, day, Dialog, moment, say } from './ui/ui.tsx';
import { undoing } from './undo.ts';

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
  const { data, isError, isPaused } = useQuery(ask.versions(body));
  // One that was put by as the text stands now is shown as that.
  const still = data?.versions[0]?.still ? data.versions[0] : null;
  const earlier = React.useMemo(() => data?.versions.slice(data.versions[0]?.still ? 1 : 0), [data]);
  const trouble = !earlier && (isError || isPaused);
  // As it stood when this was opened.
  const [first] = React.useState((): VersionInfo => ({ id: NOW, title: inLang(post, 'title', lang), before: '', at: post.updatedAt, wrote: null, name: null, still: true }));
  const versions = React.useMemo(() => (earlier || trouble ? [{ ...first, name: still?.name ?? null }, ...earlier ?? []] : null), [first, earlier, still, trouble]);
  const [picked, setPicked] = React.useState(NOW);
  /** What stood in a field, looked at in place of a text. */
  const [past, setPast] = React.useState<Past | null>(null);
  const [against, setAgainst] = React.useState<Against>('earlier');
  const [shown, setShown] = React.useState<Shown | null>(null);
  const [edit, setEdit] = React.useState(0);
  /** By the version, and the one it is held against. */
  const [counts, setCounts] = React.useState(new Map<string, Count>());
  /** The spells of writing whose versions are all in sight, by the latest in each. */
  const [open, setOpen] = React.useState<ReadonlySet<number>>(new Set());
  /** The one whose name is being written. */
  const [naming, setNaming] = React.useState<number | null>(null);
  const [scroller, setScroller] = React.useState<HTMLDivElement | null>(null);
  const texts = React.useRef(new Map<number, Promise<Text>>());

  /** What there is to pick: a whole spell, held against how it began, or each version in one that was opened. */
  const rows = React.useMemo(() => {
    if (!versions) return [];
    const times = timesOf(versions);
    const row = (index: number, end: number) => ({ id: versions[index]!.id, name: versions[index]!.name, at: times[index]!, by: versions[index + 1]?.before, first: !versions[index + 1], base: versions[end + 1] ?? null, began: times[end]!, past: null });
    return spellsOf(versions, day).flatMap(([head, end]) => {
      const opened = open.has(versions[head]!.id);
      const many = end > head;
      return [
        { ...row(head, opened ? head : end), many, opened, inner: false },
        ...(opened ? Array.from({ length: end - head }, (_, step) => ({ ...row(head + 1 + step, head + 1 + step), many: false, opened: false, inner: true })) : []),
      ];
    });
  }, [versions, open]);
  const base = rows.find(({ id }) => id === picked)?.base ?? null;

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
    const held = against === 'none' ? null : against === 'now' && picked !== NOW ? versions[0]! : base;
    Promise.all([load(picked), held && load(held.id)]).then(
      ([text, before]) => {
        if (!current) return;
        setEdit(0);
        setShown({
          id: picked, doc: text.doc,
          before: before ? before.node.toJSON() as object : null,
          beforeTitle: held && held.title !== version.title ? held.title : null,
          edits: before ? findEdits(before.node, text.node).length : 0,
        });
      },
      () => { if (current) say(t('This version will not open'), { bad: true }); },
    );
    return () => { current = false; };
  }, [picked, base, versions, against, load]);

  // One after another, so that looking at one never waits for all of them.
  React.useEffect(() => {
    let current = true;
    void (async () => {
      for (const { id, base } of rows.slice(0, COUNTED)) {
        if (!base) continue;
        try {
          const [text, before] = await Promise.all([load(id), load(base.id)]);
          if (!current) return;
          const edits = findEdits(before.node, text.node);
          setCounts((all) => new Map(all).set(`${id}:${base.id}`, { ...countEdits(text.node, edits), edits: edits.length }));
        } catch { /* It says so when it is picked. */ }
        await new Promise((resolve) => setTimeout(resolve));
        if (!current) return;
      }
    })();
    return () => { current = false; };
  }, [rows, load]);

  const version = versions?.find(({ id }) => id === shown?.id);
  const beside = (data?.past ?? []).map((past) => ({ id: past.id, name: null, at: past.at, by: past.by, first: false, base: null, began: past.at, many: false, opened: false, inner: false, past }));
  // As it is now stays at the head of them.
  const days = Map.groupBy([...rows.slice(0, 1), ...[...rows.slice(1), ...beside].sort((a, b) => b.at.localeCompare(a.at))], ({ at }) => day(at));
  const turn = (id: number) => {
    const next = new Set(open);
    if (!next.delete(id)) next.add(id);
    setOpen(next);
    setPast(null);
    setPicked(id);
  };
  const bringBack = ({ was }: Past) => {
    const there = sync.posts.find(({ id }) => id === post.id) ?? post;
    const now = Object.fromEntries(Object.keys(was).map((key) => [key, there[key as keyof Post] ?? (key.includes(':') ? '' : null)]));
    sync.update('post', post.id, known(world, was));
    say(t('Restored'), { action: undoing(sync, () => sync.update('post', post.id, now)) });
    onClose();
  };
  const differs = ({ was }: Past) => Object.entries(known(world, was)).some(([key, value]) => JSON.stringify(value) !== JSON.stringify(post[key as keyof Post] ?? (key.includes(':') ? '' : null)));
  const restore = (id: number) => {
    const failed = () => say(t('That did not work, try again'), { bad: true });
    void api.restore(id).then(({ before }) => {
      const back = () => { if (before === null) return false; void api.restore(before).then(() => undefined, failed); return true; };
      const step = before === null ? null : sync.steps.add(back);
      say(t('Restored'), step ? { action: { label: t('Undo'), run: () => { sync.steps.drop(step); back(); } } } : {});
    }, failed);
    onClose();
  };
  const call = (id: number, name: string) => {
    setNaming(null);
    if (name.trim() === (versions?.find((version) => version.id === id)?.name ?? '')) return;
    void api.nameVersion(id === NOW ? still?.id ?? body : id, name).then(
      () => answers.invalidateQueries({ queryKey: ask.versions(body).queryKey }),
      () => say(t('That did not work, try again'), { bad: true }),
    );
  };
  const mayWrite = allows(world, 'write', post);
  const edits = shown?.edits ?? 0;
  const go = (by: number) => setEdit((edit + by + edits) % edits);

  return (
    <Dialog label={t('Version history')} className="dialog-history" onClose={onClose}>
      <header className="history-top">
        <h2>{t('Version history')}</h2>
        <div className="tabs" role="group" aria-label={t('Compare')}>
          <button type="button" disabled={past !== null} aria-pressed={against === 'earlier' || (against === 'now' && picked === NOW)} onClick={() => setAgainst('earlier')}>{t('vs previous')}</button>
          <button type="button" aria-pressed={against === 'now' && picked !== NOW} disabled={past !== null || picked === NOW} onClick={() => setAgainst('now')}>{t('vs current')}</button>
          <button type="button" disabled={past !== null} aria-pressed={against === 'none'} onClick={() => setAgainst('none')}>{t('No marks')}</button>
        </div>
        <div>
          {!past && shown?.before && (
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
          {past && <Stood past={past} world={world} lang={lang} />}
          {!past && shown && version && (
            <article className="column version">
              <p className="title" lang={lang}>
                {shown.beforeTitle && <><del className="ed-cut">{shown.beforeTitle}</del> </>}
                {shown.beforeTitle === null ? version.title || titleOf(post, lang) : <ins className="ed-put">{version.title}</ins>}
              </p>
              <Writing key={shown.id} body={`version:${shown.id}`} doc={shown.doc} lang={lang} numbering={post.numbering} space={post.space} editable={false} scroller={scroller} before={shown.before} edit={edit} />
            </article>
          )}
        </div>
      </div>
      <aside className="history-list scroll">
        {[...days].map(([name, list]) => (
          <section key={name}>
            <h3>{name}</h3>
            <ul>
              {list.map(({ id, name, at, by, first, base, began, many, opened, inner, past: field }) => (
                <li key={field ? `${field.field}:${id}` : id} className={inner ? 'history-inner' : undefined}>
                  {!field && id === naming ? <NameField name={name ?? ''} onDone={(next) => call(id, next)} onLeave={() => setNaming(null)} /> : <button type="button" aria-pressed={field ? field === past : !past && id === picked} title={ago(at)} onClick={() => { setPast(field); if (!field) setPicked(id); }}>
                    {name && <b className="history-name">{name}</b>}
                    <time dateTime={at}>{id === NOW && !field ? t('Now') : !many || opened || clock.format(new Date(began)) === clock.format(new Date(at)) ? clock.format(new Date(at)) : `${clock.format(new Date(began))}–${clock.format(new Date(at))}`}</time>
                    {/* The first of them has nothing to be told apart from. */}
                    {(by || !first) && <span>
                      {by && isMe(world, by) ? <b>{t('Me')}</b> : by === 'server' ? <b>{t('Conversion')}</b> : by === 'merge' ? <b>{t('Merged')}</b> : by && <><ByMark by={by} /><b>{nameOf(world, by)}</b></>}
                      {field ? <span>{whatOf(field)}</span> : <Counted count={counts.get(`${id}:${base?.id}`)} />}
                    </span>}
                  </button>}
                  {many && <button type="button" className="history-open" aria-expanded={opened} aria-label={opened ? t('Collapse') : t('Expand')} onClick={() => turn(id)}><Icon name="right" /></button>}
                  {field && field === past && differs(field) && mayWrite && <Button kind="plain" onClick={() => bringBack(field)}>{t('Restore')}</Button>}
                  {!field && !past && id === picked && id !== naming && mayWrite && (
                    <span className="history-acts">
                      <Button icon="pencil" label={name ? t('Rename') : t('Name this version')} disabled={sync.status === 'offline'} onClick={() => setNaming(id)} />
                      {id !== NOW && <Button kind="plain" disabled={sync.status === 'offline'} onClick={() => restore(id)}>{t('Restore')}</Button>}
                    </span>
                  )}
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

function NameField({ name, onDone, onLeave }: { name: string; onDone: (name: string) => void; onLeave: () => void }) {
  const left = React.useRef(false);
  return (
    <input
      className="history-naming" defaultValue={name} maxLength={80} autoFocus placeholder={t('Name this version')} aria-label={t('Name this version')}
      onFocus={(event) => event.target.select()}
      onBlur={(event) => { if (!left.current) onDone(event.target.value); }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') event.currentTarget.blur();
        // The history itself stays open.
        else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); left.current = true; onLeave(); }
      }}
    />
  );
}

/** Tags and authors that are no more do not come back with the rest. */
const known = ({ sync }: World, was: Past['was']): Partial<PostFields> => ({
  ...was,
  ...(was.tags ? { tags: (was.tags as string[]).filter((id) => sync.tags.some((tag) => tag.id === id)) } : {}),
  ...(was.authors ? { authors: (was.authors as string[]).filter((id) => sync.settings.authors.some((author) => author.id === id)) } : {}),
});

const fieldName = ({ field }: Past) => (field.startsWith('own:') ? field.slice(4) : FIELD_NAMES[field.split(':')[0]!] ?? field);
const isBlank = (value: unknown) => (Array.isArray(value) ? value.length === 0 : typeof value !== 'boolean' && !value);
const whatOf = (past: Past) => t(isBlank(past.now[past.field]) ? '{field} removed' : '{field} changed', { field: fieldName(past) });

/** What stood in a field, and what came in its place. */
function Stood({ past, world, lang }: { past: Past; world: World; lang: string }) {
  const { was, now, field } = past;
  const words = (value: unknown): string => {
    if (typeof value === 'boolean') return t(value === (field !== 'noindex') ? 'On' : 'Off');
    if (field === 'visibility') return value === 'unlisted' ? t('Unlisted') : value === 'page' ? t('Page') : t('Everyone');
    if (field === 'comments') return value === 'closed' ? t('Close') : value === 'verified' ? t('Verified people') : t('Everyone');
    if (field === 'publishedAt' && value) return moment(String(value));
    if (!Array.isArray(value)) return String(value ?? '');
    if (field === 'langs') return listed((value as string[]).map(languageName));
    if (field === 'credits') return listed((value as Credit[]).map(({ ai, note }) => [ai.split('/').at(-1), note].filter(Boolean).join(' · ')));
    const all = field === 'tags' ? world.sync.tags : world.sync.settings.authors;
    return listed((value as string[]).map((id) => all.find((one) => one.id === id)?.name ?? t('Deleted')));
  };
  const caption = lineOf({ caption: String(was.shareImageCaption ?? ''), by: (was.shareImageBy ?? null) as PictureBy | null }, lang ?? '');
  return (
    <article className="column version">
      {field === 'shareImage' && was.shareImage
        ? (
          <figure className="cover">
            <Img key={String(was.shareImage)} src={atWidth(String(was.shareImage), 1600)} alt={String(was.shareImageAlt ?? '')} referrerPolicy="no-referrer" />
            {caption.length > 0 && <figcaption className="ed-caption"><Caption line={caption} /></figcaption>}
          </figure>
        )
        : <><p className="past-name">{fieldName(past)}</p><p className="past-text" lang={lang}><del className="ed-cut">{words(was[field])}</del>{!isBlank(now[field]) && <ins className="ed-put">{words(now[field])}</ins>}</p></>}
    </article>
  );
}

function Counted({ count }: { count?: Count }) {
  if (!count) return null;
  const { added, removed, edits } = count;
  if (!added && !removed) return edits ? t('{count} changes', { count: edits }) : t('No changes');
  return <>{added > 0 && <span className="count-added">+{added}</span>}{removed > 0 && <span className="count-removed">−{removed}</span>}</>;
}
