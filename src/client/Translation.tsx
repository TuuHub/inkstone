// A text in another language than its own: how it begins, and how it keeps up with its original.

import type { Editor } from '@tiptap/core';
import * as React from 'react';

import { madeFrom, MODEL, type Behind } from '#core/shared/behind.ts';
import { isEmpty } from '#core/shared/checks.ts';
import { bodyId, inLang, langField, type Post } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { api, Refused } from './api.ts';
import { languageName, titleOf, useAgents, useText, useWorld, type Reading } from './library.tsx';
import { ByMark } from './Marks.tsx';
import { offers, take, useThreads, type Thread } from './Margin.tsx';
import { Button, Icon, say, Unfold, useLatest } from './ui/ui.tsx';

/** From now on it is held against the original as it is now. */
export const catchUp = (lang: string, marks: string) => ({ [`madeFrom:${lang}`]: marks });

/** What the suggestions of the model beside a text were made from, by the text, as long as this page is open. */
const madeOf = new Map<string, string>();

interface Translator {
  name: string;
  ask: () => void;
  /** It is at it, or has been asked and has not answered. */
  busy: boolean;
  /** Its answer comes into the page by itself. */
  own: boolean;
  /** What it laid beside the text. */
  offered: Thread[];
}

/** Who to ask: an agent, of whom whoever listens hears of it at once, or else the model the server was given. */
function useTranslator(post: Post, lang: string, wish: string): Translator | null {
  const { sync, library } = useWorld();
  const agents = useAgents(post);
  const body = bodyId(post, lang);
  const threads = useThreads(body);
  const [at, setAt] = React.useState('');
  const agent = agents.find(({ listens }) => listens) ?? agents[0];
  const offered = threads.filter((thread) => thread.first.by === MODEL && offers(thread));
  if (agent) {
    const waits = threads.find(({ first, answers }) => first.asks && !first.quote && !answers.length);
    return { name: waits?.first.asks ?? agent.name, busy: waits !== undefined, own: false, offered, ask: () => { sync.createRemark({ post: post.id, body, text: wish, asks: agent.name }); } };
  }
  if (!library.asks) return offered.length ? { name: MODEL, busy: false, own: true, offered, ask: () => undefined } : null;
  const ask = async () => {
    setAt(body);
    try {
      const made = await api.translate(post.id, lang);
      if (made.done === 'suggested' && made.places) madeOf.set(body, made.marks);
      else if (made.done === 'suggested') say(t('It found nothing to change'), { action: { label: t('Mark as up to date'), run: () => sync.update('post', post.id, catchUp(lang, made.marks)) } });
    } catch (error) {
      const status = error instanceof Refused ? error.status : 0;
      // Somebody has begun to write meanwhile, and that is there to be seen.
      if (status !== 409) say(status === 413 ? t('This post is too long for that') : t('No answer, try again'), { bad: true });
    } finally {
      setAt((now) => (now === body ? '' : now));
    }
  };
  return { name: MODEL, busy: at === body, own: true, offered, ask: () => void ask() };
}

const Waits = ({ name }: { name: string }) => <span className="translate-waits"><ByMark by={name} size={18} />{t('Waiting for {name}', { name })}</span>;

/** Over a translation nobody has begun. */
export function Translate({ post, lang, editor, marks }: { post: Post; lang: string; editor: Editor | null; marks: string }) {
  const { sync, read } = useWorld();
  const translator = useTranslator(post, lang, t('Translate this post into {language}', { language: languageName(lang) }));
  const from = async () => {
    const held = sync.open(post.id);
    await held.ready;
    // Somebody may have begun to write while it was on its way.
    if (editor && !editor.isDestroyed && isEmpty(editor.state.doc)) editor.commands.setContent(read(held.doc).toJSON() as object, { emitUpdate: true });
    held.release();
    sync.update('post', post.id, { ...(inLang(post, 'title', lang) ? {} : { [langField(post, 'title', lang)]: post.title }), ...catchUp(lang, marks) }, true);
    editor?.commands.focus('start');
  };
  // Where the words will be. It takes a while, and this says that something is going on.
  if (translator?.own && translator.busy) return (
    <div className="translate-comes prose coming" role="status">
      <p className="translate-waits"><Icon name="tongue" />{t('{name} is translating', { name: translator.name })}</p>
      <p><i /><i /><i /></p>
      <p><i /><i /></p>
    </div>
  );
  return (
    <div className="translate">
      {translator && (translator.busy ? <Waits name={translator.name} /> : <Button kind="main" icon="tongue" onClick={translator.ask}>{t('Have {name} translate it', { name: translator.name })}</Button>)}
      <Button kind="plain" icon="copy" onClick={() => void from()}>{t('Copy from {language}', { language: languageName(post.lang) })}</Button>
    </div>
  );
}

/** Over a translation whose original says something else by now, or that has suggestions waiting. */
export function FallenBehind({ post, lang, editor, behind, marks }: { post: Post; lang: string; editor: Editor | null; behind: Behind; marks: string }) {
  const world = useWorld();
  const { sync } = world;
  const translator = useTranslator(post, lang, t('Bring this translation up to date with the original'));
  const [open, setOpen] = React.useState(false);
  const list = React.useId();
  const body = bodyId(post, lang);
  const offered = translator?.offered ?? [];
  const settled = useLatest(() => {
    const made = madeOf.get(body);
    madeOf.delete(body);
    if (made) sync.update('post', post.id, catchUp(lang, made));
  });
  // Once somebody has said yes or no to each, it says what the original said when they were made.
  const had = React.useRef(0);
  React.useEffect(() => { if (had.current && !offered.length) settled(); had.current = offered.length; }, [offered.length, settled]);

  if (offered.length) return (
    <section className="translate-card" aria-label={t('Translation')}>
      <div className="translate-line">
        <p role="status"><ByMark by={MODEL} size={18} />{t('{name} suggests {n} change|{name} suggests {n} changes', { name: MODEL, n: offered.length })}</p>
        {/* They can be here before the word of what they were made from is. */}
        <Button kind="main" icon="check" disabled={!editor || translator?.busy} onClick={() => take(world, editor, offered)}>{t('Accept all')}</Button>
      </div>
    </section>
  );
  const places = Math.max(behind.changed.length, behind.gone) + Number(behind.title);
  return (
    <section className="translate-card" aria-label={t('Translation')}>
      <div className="translate-line">
        {places
          ? <button type="button" className="translate-what" aria-expanded={open} aria-controls={list} onClick={() => setOpen(!open)}><i />{t('The original has changed in {n} place|The original has changed in {n} places', { n: places })}<Icon name="down" /></button>
          : <p><i />{t('The original is in another order')}</p>}
        {translator?.busy && !translator.own && <Waits name={translator.name} />}
        <Button icon="check" disabled={translator?.busy && translator.own} onClick={() => sync.update('post', post.id, catchUp(lang, marks))}>{t('Mark as up to date')}</Button>
        {translator && (translator.own || !translator.busy) && (
          <Button kind="main" icon="tongue" disabled={translator.busy} onClick={translator.ask}>{translator.busy ? t('Translating') : t('Have {name} update it', { name: translator.name })}</Button>
        )}
        <Unfold open={open && places > 0} className="translate-more"><div id={list}><Changed post={post} behind={behind} /></div></Unfold>
      </div>
    </section>
  );
}

/** What the original says now where it is not what it was. What it said before is not kept beside the translation. */
function Changed({ post, behind }: { post: Post; behind: Behind }) {
  const { read } = useWorld();
  const text = useText(post.id);
  const node = text && read(text.doc);
  const gone = behind.gone - behind.changed.length;
  return (
    <ul className="translate-changed" lang={post.lang}>
      {behind.title && <li><b>{titleOf(post)}</b></li>}
      {node && behind.changed.filter((at) => at < node.childCount).map((at) => <li key={at}>{node.child(at).textContent || t('A picture or something else without words')}</li>)}
      {gone > 0 && <li data-gone="" lang={document.documentElement.lang}>{t('{n} paragraph was taken out|{n} paragraphs were taken out', { n: gone })}</li>}
    </ul>
  );
}

/** A translation somebody begins to write by hand is made from the original they have now. */
export function useBegun(post: Post, lang: string, editor: Editor | null, { texts, marks, whole }: Reading): void {
  const { sync } = useWorld();
  const was = React.useRef<{ body: string; empty: boolean } | null>(null);
  const empty = texts[lang]?.empty;
  React.useEffect(() => {
    if (!whole || empty === undefined || lang === post.lang) return;
    const body = bodyId(post, lang);
    // What others write comes in here too. They note it themselves.
    if (was.current?.body === body && was.current.empty && !empty && editor?.isFocused && !madeFrom(post, lang)) sync.update('post', post.id, catchUp(lang, marks), true);
    was.current = { body, empty };
  }, [whole, empty, lang, post, editor, marks, sync]);
}
