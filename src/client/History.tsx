// How a text stood before, over the whole window: the text with everything
// marked that one version changed, and the versions beside it.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import * as Y from 'yjs';

import { Caption } from './CaptionField.tsx';
import { coverAt, CoverFigure } from './Cover.tsx';
import { lineOf } from '#core/shared/caption.ts';
import { bodyId, inLang, type Credit, type Fact, type PictureBy, type Post, type PostFields } from '#core/shared/model.ts';
import type { Past } from '#core/shared/past.ts';
import { spellsOf, timesOf } from '#core/shared/spells.ts';
import { listed, locale, t } from '#core/shared/words.ts';
import { countEdits, findEdits, placesOf } from '#tiptap/index.ts';
import { answers, ask } from './answers.ts';
import { api, type VersionInfo } from './api.ts';
import { Writing } from './editor/Writing.tsx';
import { allows, isMe, languageName, nameOf, titleOf, useWorld, type World } from './library.tsx';
import { ByMark } from './Marks.tsx';
import { FIELD_NAMES } from './parts.tsx';
import { LEVEL_NAMES } from './names.ts';
import { Img } from './ui/Img.tsx';
import { ago, Button, day, Dialog, moment, say, Switch } from './ui/ui.tsx';
import { undoing } from './undo.ts';

/** Stands for the text as it is, at the head of the versions. */
const NOW = 0;
/** Beyond this many versions, only the ones looked at are counted. */
const COUNTED = 40;
const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false });

interface Text { doc: Y.Doc; node: ProseMirrorNode }
interface Count { added: number; removed: number; edits: number }
interface Shown { id: number; doc: Y.Doc; before: object | null; beforeTitle: string | null; places: number }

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
  const [marked, setMarked] = React.useState(true);
  const [shown, setShown] = React.useState<Shown | null>(null);
  const [place, setPlace] = React.useState(0);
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
    Promise.all([load(picked), base && load(base.id)]).then(
      ([text, before]) => {
        if (!current) return;
        setPlace(0);
        setShown({
          id: picked, doc: text.doc,
          before: before ? before.node.toJSON() as object : null,
          beforeTitle: base && base.title !== version.title ? base.title : null,
          places: before ? (placesOf(text.node, findEdits(before.node, text.node)).at(-1) ?? -1) + 1 : 0,
        });
      },
      () => { if (current) say(t('This version will not open'), { bad: true }); },
    );
    return () => { current = false; };
  }, [picked, base, versions, load]);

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
    const failed = () => say(t('Failed, try again'), { bad: true });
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
    // What was typed just before belongs to it.
    void sync.handedOver().then(() => {
      // Not one without what is on the screen. Which one that is by now, the server knows.
      if (id === NOW) sync.sight(post.id);
      return api.nameVersion(id === NOW ? body : id, name);
    }).then(
      () => answers.invalidateQueries({ queryKey: ask.versions(body).queryKey }),
      () => say(t('Failed, try again'), { bad: true }),
    );
  };
  const mayWrite = allows(world, 'write', post);
  const places = shown?.places ?? 0;
  const go = (by: number) => setPlace((place + by + places) % places);
  const offline = sync.status === 'offline';

  return (
    <Dialog label={t('Version history')} className="dialog-history" onClose={onClose}>
      <header className="history-top">
        <h2>{t('Version history')}</h2>
        <Button icon="close" label={t('Close')} onClick={onClose} />
      </header>
      <div className="history-text">
        <div ref={setScroller} className="scroll page">
          {past && <Stood past={past} world={world} lang={lang} />}
          {!past && shown && version && (
            <article className="column version">
              <p className="title" lang={lang}>
                {shown.beforeTitle === null || !marked ? version.title || titleOf(post, lang) : <ins className="ed-put">{version.title}</ins>}
                {marked && shown.beforeTitle && <del className="ed-cut">{shown.beforeTitle}</del>}
              </p>
              <Writing key={shown.id} body={`version:${shown.id}`} doc={shown.doc} lang={lang} numbering={post.numbering} space={post.space} editable={false} scroller={scroller} before={marked ? shown.before : null} edit={place} />
            </article>
          )}
        </div>
        {(past || shown) && (
          <div className="history-bar" role="toolbar" aria-label={t('Version')}>
            {!past && shown?.before && <>
              <label><Switch on={marked} onChange={setMarked} label={t('Highlights')} /><span aria-hidden="true">{t('Highlights')}</span></label>
              <div className="history-steps" data-off={marked ? undefined : ''}>
                <span>{places > 0 ? `${place + 1} / ${places}` : t('No changes')}</span>
                {places > 0 && <>
                  <Button icon="down" className="history-back" disabled={!marked} label={t('Previous change')} onClick={() => go(-1)} />
                  <Button icon="down" disabled={!marked} label={t('Next change')} onClick={() => go(1)} />
                </>}
              </div>
            </>}
            {mayWrite && (past
              ? <Button kind="main" disabled={!differs(past)} onClick={() => bringBack(past)}>{t('Restore')}</Button>
              : <Button kind="main" disabled={offline || picked === NOW} onClick={() => restore(picked)}>{t('Restore')}</Button>)}
          </div>
        )}
      </div>
      <aside className="history-list scroll">
        {[...days].map(([name, list]) => (
          <section key={name}>
            <h3>{name}</h3>
            <ul>
              {list.map(({ id, name, at, by, first, base, began, many, opened, inner, past: field }) => (
                <li key={field ? `${field.field}:${id}` : id} className={inner ? 'history-inner' : undefined}>
                  {!field && id === naming ? <NameField name={name ?? ''} onDone={(next) => call(id, next)} onLeave={() => setNaming(null)} /> : <button type="button" aria-pressed={field ? field === past : !past && id === picked} data-tip={ago(at)} onClick={() => { setPast(field); if (!field) setPicked(id); }}>
                    {name && <b className="history-name">{name}</b>}
                    <time dateTime={at}>{id === NOW && !field ? t('Now') : !many || opened || clock.format(new Date(began)) === clock.format(new Date(at)) ? clock.format(new Date(at)) : `${clock.format(new Date(began))}–${clock.format(new Date(at))}`}</time>
                    {/* The first of them has nothing to be told apart from. */}
                    {(by || !first) && <span>
                      {by === 'server' ? <b>{t('Conversion')}</b> : by === 'merge' ? <b>{t('Merged')}</b> : by && <><ByMark by={by} /><b>{isMe(world, by) ? t('Me') : nameOf(world, by)}</b></>}
                      {field ? <span>{whatOf(field)}</span> : <Counted count={counts.get(`${id}:${base?.id}`)} />}
                    </span>}
                  </button>}
                  {!(id === naming && !field) && <span className="history-acts">
                    {!field && !past && id === picked && mayWrite && <Button icon="pencil" label={name ? t('Rename') : t('Name this version')} disabled={offline} onClick={() => setNaming(id)} />}
                    {many && <Button icon="right" className="history-open" aria-expanded={opened} label={opened ? t('Collapse') : t('Expand')} onClick={() => turn(id)} />}
                  </span>}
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
    if (field === 'paywall') return LEVEL_NAMES[value as keyof typeof LEVEL_NAMES] ?? '';
    if (field === 'publishedAt' && value) return moment(String(value));
    if (!Array.isArray(value)) return String(value ?? '');
    if (field === 'langs' || field === 'keptBack') return listed((value as string[]).map(languageName));
    if (field === 'facts') return (value as Fact[]).map(({ name, value: text }) => t('{by}: {text}', { by: name, text })).join('\n');
    if (field === 'credits') return listed((value as Credit[]).map(({ ai, note }) => [ai.split('/').at(-1), note].filter(Boolean).join(' · ')));
    const all = field === 'tags' ? world.sync.tags : world.sync.settings.authors;
    return listed((value as string[]).map((id) => all.find((one) => one.id === id)?.name ?? t('Deleted')));
  };
  const caption = lineOf({ caption: String(was.shareImageCaption ?? ''), by: (was.shareImageBy ?? null) as PictureBy | null }, lang ?? '');
  return (
    <article className="column version">
      {field === 'shareImage' && was.shareImage
        ? (
          <CoverFigure src={coverAt({ shareImage: String(was.shareImage) })}>
            <Img key={String(was.shareImage)} src={coverAt({ shareImage: String(was.shareImage) })} alt={String(was.shareImageAlt ?? '')} referrerPolicy="no-referrer" />
            {caption.length > 0 && <figcaption className="ed-caption"><Caption line={caption} /></figcaption>}
          </CoverFigure>
        )
        : <><p className="past-name">{fieldName(past)}</p><p className="past-text" lang={lang}>{!isBlank(now[field]) && <ins className="ed-put">{words(now[field])}</ins>}<del className="ed-cut">{words(was[field])}</del></p></>}
    </article>
  );
}

function Counted({ count }: { count?: Count }) {
  if (!count) return null;
  const { added, removed, edits } = count;
  if (!added && !removed) return edits ? t('{count} changes', { count: edits }) : t('No changes');
  return <>{added > 0 && <span>+{added}</span>}{removed > 0 && <span>−{removed}</span>}</>;
}
