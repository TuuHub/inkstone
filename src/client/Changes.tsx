// At the foot of a post, until the owner has looked at what agents did to it.
// Opened, it goes through them like the commits of a pull request: who changed
// what and how much, each kept or taken back on its own. In the text all of it is
// marked from the beginning, for who did not turn that off.

import type { Editor } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';
import * as React from 'react';

import { bodyId, isPerson, type Part, type Post } from '#core/shared/model.ts';
import { listed, t } from '#core/shared/words.ts';
import { changesBehind, countEdits, findEdits, followBefore, placesOf } from '#tiptap/index.ts';
import { api } from './api.ts';
import { isFromOthers } from './editor/place.ts';
import { useStatus, useTags, useWorld } from './library.tsx';
import { ByMark } from './Marks.tsx';
import { countOf, type Caller } from '#core/shared/needs.ts';
import { FIELD_NAMES, Looks } from './parts.tsx';
import { prefer, usePrefs } from './prefs.ts';
import { go, to } from './route.ts';
import { BackBar } from './stage.tsx';
import { Faces, inFull, named, needItems, touched, useNeeds, type Seeing } from './Waiting.tsx';
import { Icon } from '#ui/icons.tsx';
import { sure } from '#ui/Over.tsx';
import { Ago, ago, Button, Menu, NARROW, Pop, say, useMedia } from './ui/ui.tsx';
import { keeping } from './undo.ts';

/** The text they are held against, and which of the changes is looked at. */
export interface Looking {
  body: string;
  before: object;
  /** -1 where they are only marked, and nobody goes through them. */
  edit: number;
  /** Nobody asked for this one just now, which is no reason to go there. */
  stays?: boolean;
}
/** For so long the notice lies over the text. After that it is a face in the corner. */
const LIES_MS = 10_000;
/** Which were put there, by the post and when it was last changed: another change is told of anew. */
const away = new Map<string, string>();
interface One extends Part { before: object | null; added: number; removed: number; edits: number }
interface Open { all: One; parts: One[] }

export function Changes({ post, lang, editor, comes = false, called, onLook, seeing, here }: {
  post: Post;
  lang: string;
  editor: Editor | null;
  /** It is only a moment away, so nothing looks as if it could not be done. */
  comes?: boolean;
  /** Goes up each time something else on the page asks to see them. */
  called: number;
  onLook: (looking: Looking | null) => void;
  seeing: Seeing;
  /** What is to be said of the text in sight alone, which goes before all that is not about it. */
  here: React.ReactElement | null;
}) {
  const { unread, asked } = post;
  const body = bodyId(post, lang);
  const narrow = useMedia(NARROW);
  const { stacked, marks } = usePrefs();
  const isOff = useStatus() === 'offline';
  const needs = useNeeds().get(post.id) ?? [];
  const { sync } = useWorld();
  const [busy, setBusy] = React.useState(false);
  const [open, setOpen] = React.useState<Open | null>(null);
  /** Whose are marked, or null for everybody's. */
  const [whose, setWhose] = React.useState<string | null>(null);
  const [edit, setEdit] = React.useState(0);
  /** Somebody had enough of them, until more is changed. */
  const [shut, setShut] = React.useState<string | null>(null);
  /** Whether something was just kept or taken back here, and in which text they were looked at. */
  const decided = React.useRef(false);
  const looked = React.useRef(body);
  /** The text as it was when they were counted. Null while there was no editor to have one. */
  const counted = React.useRef<Editor['state']['doc'] | null>(null);

  const run = (work: Promise<unknown>, done?: string) => {
    setBusy(true);
    work.then(() => { if (done) say(done); }, () => say(t('Failed, try again'), { bad: true })).finally(() => setBusy(false));
  };
  const settle = (work: Promise<unknown>, done?: string) => {
    decided.current = true;
    work.catch(() => { decided.current = false; });
    run(work, done);
  };
  /** The text as it would be without them. What was written here has to be there first, or it would count as theirs. */
  const without = async (by?: string): Promise<object | null> => {
    await sync.handedOver();
    const was = editor?.state.doc;
    const { doc } = await api.without(post.id, body, by);
    if (!doc || !editor || editor.isDestroyed || !was || was === editor.state.doc) return doc;
    return (followBefore(editor.schema.nodeFromJSON(doc), was, editor.state.doc)?.toJSON() as object | undefined) ?? doc;
  };
  const keep = (by?: string) => api.keep(post.id, by).then((kept) => keeping(sync, [{ post: post.id, kept }]));
  const read = async (): Promise<Open> => {
    const parts = await api.parts(post.id);
    const held = async (part: Part, by?: string): Promise<One> => {
      const before = part.bodies.includes(body) ? await without(by) : null;
      counted.current = editor?.state.doc ?? null;
      const edits = before && editor ? findEdits(editor.schema.nodeFromJSON(before), editor.state.doc) : [];
      return { ...part, before, edits: editor ? (placesOf(editor.state.doc, edits).at(-1) ?? -1) + 1 : 0, ...(editor ? countEdits(editor.state.doc, edits) : { added: 0, removed: 0 }) };
    };
    const everybody = { by: '', at: '', bodies: parts.flatMap(({ bodies }) => bodies), fields: {} };
    // Of one alone, everything is theirs.
    const [all, ...each] = await Promise.all([held(everybody), ...(parts.length > 1 ? parts.map((part) => held(part, part.by)) : [])]);
    return { all, parts: each.length ? each : parts.map((part) => ({ ...all, ...part })) };
  };
  const look = (now: Open, by: string | null, at: number, stays = false) => {
    const { before } = by === null ? now.all : now.parts.find((part) => part.by === by) ?? now.all;
    setOpen(now);
    setWhose(by);
    setEdit(at);
    onLook(before && { body, before, edit: at, stays });
  };
  const close = () => { setOpen(null); setWhose(null); setShut(unread?.at ?? null); onLook(null); };
  const show = () => run(read().then((all) => { looked.current = body; look(all, null, 0); }));
  React.useEffect(() => { if (called && unread && editor && !open) show(); }, [called]); // eslint-disable-line react-hooks/exhaustive-deps
  const looks = open !== null;
  /** They are known of before the text that has them is here: then there is nothing to count until it comes. */
  const early = open !== null && open.all.before !== null && open.all.edits === 0;
  const [came, setCame] = React.useState(0);
  const isMarked = marks && !open && Boolean(unread?.bodies.includes(body)) && shut !== unread?.at;
  // Whoever writes on here is followed in the text itself. What others write is only told apart where all of it is.
  React.useEffect(() => {
    if (!(looks || isMarked) || !editor) return undefined;
    let timer = 0;
    const again = () => setCame((times) => times + 1);
    const hear = ({ transaction }: { transaction: Transaction }) => {
      if (!isFromOthers(transaction) && !(transaction.docChanged && changesBehind(editor.state))) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(again, 300);
    };
    editor.on('transaction', hear);
    // It came between the counting and this.
    if (early && counted.current !== editor.state.doc) again();
    return () => { window.clearTimeout(timer); editor.off('transaction', hear); };
  }, [early, looks, isMarked, editor]);
  React.useEffect(() => {
    if (looks) return undefined;
    if (!isMarked) { onLook(null); return undefined; }
    let current = true;
    // Nobody asked for it, so nobody is told that it did not work. The notice still says that there are some.
    without().then((before) => { if (current) onLook(before && { body, before, edit: -1, stays: true }); }, () => undefined);
    return () => { current = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looks, isMarked, unread?.at, unread?.by.join('\n'), body, came, isOff]);
  // Somebody changed more, or something was decided: what is open goes along, and closes with the last of it.
  React.useEffect(() => {
    if (!looks) return undefined;
    let current = true;
    if (!unread) close();
    else read().then((now) => {
      if (!current) return;
      const by = now.parts.length > 1 && now.parts.some((part) => part.by === whose) ? whose : null;
      const { edits } = now.parts.find((part) => part.by === by) ?? now.all;
      // After one's own decision comes the first of what is left, and in another language the first there.
      const goes = decided.current || early || looked.current !== body;
      decided.current = false;
      looked.current = body;
      look(now, by, goes ? 0 : Math.max(0, Math.min(edit, edits - 1)), !goes);
    }, () => { if (current) close(); });
    return () => { current = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread?.at, unread?.by.join('\n'), body, came]);

  // On a phone it stands over the text and goes with it.
  const [isAway, notice] = useAway(post.id, unread && !open && !narrow ? unread.at : null);

  if (here && !open && !unread?.bodies.includes(body)) return here;
  const now = needs.find(({ kind }) => kind === (unread ? 'changes' : 'publish'));
  if (!now) return needs.some(({ kind }) => kind === 'back') ? <BackBar post={post} /> : null;
  const rest = needs.filter((need) => need !== now && need.kind !== 'back' && need.kind !== 'late');
  // What else waits is not more of the same: its sign says what it is, and it stands apart from what is done about this.
  const others = rest.flatMap((need) => (need.kind === 'changes' ? [] : inFull(need)));
  const more = rest.length > 0 && (
    <Pop label={t('For you')} placement="top-end" button={(props) => (
      <button type="button" className="button button-quiet entry-rest" aria-label={listed(others)} data-tip={others.join('\n')} {...props}>
        {rest.map((need) => <React.Fragment key={need.kind}><Icon name={need.kind === 'answer' ? 'comment' : 'upload'} />{need.kind === 'answer' && countOf([need])}</React.Fragment>)}
      </button>
    )}>
      {(shut) => <Menu items={needItems(post, rest, seeing)} onDone={shut} />}
    </Pop>
  );
  if (!unread) {
    return (
      <div className="agent-bar" role="region" aria-label={t('For you')}>
        <Whose by={now.by} />
        <div className="agent-said"><p>{t('{by} asks to publish', { by: asked!.by })}</p>{asked!.note && <p data-whole>{asked!.note}</p>}</div>
        {narrow ? <Button icon="close" label={t('Dismiss')} disabled={busy} onClick={() => run(api.dismiss(post.id))} /> : <Button kind="plain" disabled={busy} onClick={() => run(api.dismiss(post.id))}>{t('Dismiss')}</Button>}
        <Button kind="main" disabled={busy} onClick={seeing.publish}>{t('View')}</Button>
        {more}
      </div>
    );
  }

  const several = unread.by.length > 1;
  const whys = (unread.jobs ?? []).flatMap(({ why }) => why || []);
  const made = becameOf(post) || whys.join(' · ');
  const revert = async () => {
    const { by } = unread;
    // Only of those that were named: another may have written while it was asked.
    if (await sureToRevert(by)) run(api.takeBack(post.id, by), t('Reverted'));
  };
  const decide = (
    <>
      <Button className="agent-decide" kind="plain" disabled={busy} onClick={() => void revert()}>{several ? t('Revert all') : t('Revert')}</Button>
      <Button className="agent-decide" kind="main" disabled={busy} onClick={() => run(keep())}>{several ? t('Keep all') : t('Keep')}</Button>
    </>
  );
  if (!open) {
    const words = narrow ? t('{field} changed', { field: touched(unread) }) : t('{by} changed {what}', { by: named(now.by), what: touched(unread) });
    if (isAway) return <button type="button" className="agent-away" aria-label={words} data-tip={words} onClick={notice.back}><Whose by={now.by} /></button>;
    return (
      <div className="agent-bar" role="region" aria-label={t('Agent changes')} ref={notice.ref}>
        <Looks
          mark={<Whose by={now.by} />} words={words} made={made}
          tip={[...whys, ago(unread.at)].join(' · ')} disabled={busy || (!editor && !comes)} onOpen={show}
        />
        {decide}
        {more}
      </div>
    );
  }
  const { edits } = whose === null ? open.all : open.parts.find(({ by }) => by === whose) ?? open.all;
  const step = (by: number) => look(open, whose, (edit + by + edits) % edits);
  return (
    <div className="agent-bar agent-open" role="region" aria-label={t('Agent changes')}>
      <ul className="parts scroll">
        {open.parts.map((part) => (
          <li key={part.by} data-picked={part.by === whose ? '' : undefined}>
            <div className="part">
              <button type="button" className="part-who" aria-pressed={several ? part.by === whose : undefined} onClick={() => look(open, several && part.by !== whose ? part.by : null, 0)}>
                <ByMark by={part.by} size={18} />
                <b>{part.by}</b>
                <span className="part-count">
                  {part.added > 0 && <span className="count-added">+{part.added}</span>}
                  {part.removed > 0 && <span className="count-removed">−{part.removed}</span>}
                </span>
                <Ago at={part.at} />
              </button>
              {several && (
                <span className="part-do">
                  <Button icon="undo" label={t('Revert')} disabled={busy} onClick={() => void sureToRevert([part.by]).then((yes) => { if (yes) settle(api.takeBack(post.id, part.by), t('Reverted')); })} />
                  <Button icon="check" label={t('Keep')} disabled={busy} onClick={() => settle(keep(part.by))} />
                </span>
              )}
            </div>
            <Fields of={part.fields} />
            {part.bodies.filter((other) => other !== body).map((other) => (
              <p key={other} className="part-field"><button type="button" onClick={() => go(to.text(post, other.split(':')[1] ?? post.lang))}>{t('Text')} · {other.split(':')[1] ?? post.lang}</button></p>
            ))}
          </li>
        ))}
      </ul>
      <div className="part-foot">
        {narrow ? <Button icon="close" label={t('Collapse')} onClick={close} /> : <Button onClick={close}>{t('Collapse')}</Button>}
        {edits > 1 && (
          <span className="history-steps">
            <Button icon="down" className="history-back" label={t('Previous change')} onClick={() => step(-1)} />
            <span>{edit + 1} / {edits}</span>
            <Button icon="down" label={t('Next change')} onClick={() => step(1)} />
          </span>
        )}
        {edits > 0 && <Button icon="stacked" label={t('Paragraph by paragraph')} aria-pressed={stacked} onClick={() => prefer({ stacked: !stacked })} />}
        <i className="part-apart" />
        {decide}
      </div>
    </div>
  );
}

/** Whether the notice of what was changed then has gone to the corner. It does by itself, but not from under a hand. */
function useAway(post: string, at: string | null): [boolean, { ref: React.RefObject<HTMLDivElement | null>; back: () => void }] {
  const ref = React.useRef<HTMLDivElement>(null);
  const [, look] = React.useReducer((n: number) => n + 1, 0);
  const isAway = at !== null && away.get(post) === at;
  React.useEffect(() => {
    if (at === null || isAway) return undefined;
    const put = () => {
      // Nor while nobody can have seen it.
      if (document.hidden || ref.current?.matches(':hover, :focus-within, :has([aria-expanded="true"])')) { timer = window.setTimeout(put, LIES_MS / 4); return; }
      away.set(post, at);
      look();
    };
    let timer = window.setTimeout(put, LIES_MS);
    return () => window.clearTimeout(timer);
  }, [post, at, isAway]);
  return [isAway, { ref, back: () => { away.delete(post); look(); } }];
}

/** Their faces, with the sign of an agent on them: a letter alone could be anybody's. */
function Whose({ by }: { by: Caller[] }) {
  return <span className="agent-whose"><Faces of={by} size={34} />{by.every((one) => !one.guest && !isPerson(one.by)) && <Icon name="bot" />}</span>;
}

/** Their words go out of the text at once, and there is no step back to them. */
export const sureToRevert = (by: string[], n = 1): Promise<boolean> =>
  sure(t('Revert the changes by {names}?', { names: listed(by) }), t('Revert'), n > 1 ? t('In {n} post|In {n} posts', { n }) : undefined);

/** What a field says now, where one of words is all that was changed. */
function becameOf(post: Post): string {
  const { bodies, fields } = post.unread!;
  const [field] = fields;
  const now = field && fields.length === 1 && !bodies.length && WORDS.has(field.split(':')[0]!) ? post[field as keyof Post] : '';
  return typeof now === 'string' ? now : '';
}

/** What stood in the properties and what stands there now, as far as words can say it. */
function Fields({ of }: { of: Part['fields'] }) {
  const tags = useTags();
  const said = (field: string, value: unknown): string[] => (field === 'tags' ? (Array.isArray(value) ? value : []).flatMap((id) => tags.find((tag) => tag.id === id)?.name ?? [])
    : typeof value === 'string' && WORDS.has(field.split(':')[0]!) && value ? [value] : []);
  return Object.entries(of).map(([field, { from, to: now }]) => {
    const [was, is] = [said(field, from), said(field, now)];
    const [gone, come] = [was.filter((one) => !is.includes(one)), is.filter((one) => !was.includes(one))];
    return (
      <p key={field} className="part-field">
        <span>{FIELD_NAMES[field.split(':')[0]!] ?? field}</span>
        {gone.map((one) => <React.Fragment key={one}><del>{one}</del> </React.Fragment>)}
        {come.map((one) => <React.Fragment key={one}><ins>{one}</ins> </React.Fragment>)}
      </p>
    );
  });
}
/** The fields that are words. Of the others it is enough to say that they changed. */
const WORDS = new Set(['title', 'excerpt', 'seoTitle', 'seoDescription', 'slug', 'canonical', 'shareImageAlt', 'shareImageCaption']);
