// A text in another language than its own: how it begins, and how it keeps up with its original.

import type { Editor } from '@tiptap/core';
import * as React from 'react';

import { madeFrom, MODEL, type Behind } from '#core/shared/behind.ts';
import { isEmpty } from '#core/shared/checks.ts';
import { bodyId, inLang, langField, type Post } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { api, Refused } from './api.ts';
import { languageName, useAgents, useWorld, type Reading } from './library.tsx';
import { useThreads } from './Margin.tsx';
import { say } from './ui/ui.tsx';

/** From now on it is held against the original as it is now. */
export const catchUp = (lang: string, marks: string) => ({ [`madeFrom:${lang}`]: marks });

/** The agent to ask: whoever listens hears of it at once. */
function useTranslator(post: Post, lang: string) {
  const { sync, library } = useWorld();
  const agents = useAgents(post);
  const body = bodyId(post, lang);
  const [at, setAt] = React.useState('');
  const agent = agents.find(({ listens }) => listens) ?? agents[0];
  const threads = useThreads(body);
  const waits = threads.some(({ first, answers }) => first.asks && !first.quote && !answers.length);
  // With no agent, the model the server was given. It writes, or lays beside what is there, by itself.
  if (!agent && library.asks && !threads.some(({ first }) => first.by === MODEL)) {
    const ask = async () => {
      setAt(body);
      try {
        const made = await api.translate(post.id, lang);
        if (made.done === 'suggested' && !made.places) say(t('It found nothing to change'));
      } catch (error) {
        const status = error instanceof Refused ? error.status : 0;
        // Somebody has begun to write meanwhile, and that is there to be seen.
        if (status !== 409) say(status === 413 ? t('This post is too long for that') : t('No answer, try again'), { bad: true });
      } finally {
        setAt((now) => (now === body ? '' : now));
      }
    };
    return { name: MODEL, busy: at === body, ask: () => void ask() };
  }
  return agent && !waits ? { name: agent.name, busy: false, ask: (text: string) => { sync.createRemark({ post: post.id, body, text, asks: agent.name }); } } : null;
}

/** Over a translation nobody has begun. */
export function Translate({ post, lang, editor, marks }: { post: Post; lang: string; editor: Editor | null; marks: string }) {
  const { sync, read } = useWorld();
  const translator = useTranslator(post, lang);
  const from = async () => {
    const held = sync.open(post.id);
    await held.ready;
    // Somebody may have begun to write while it was on its way.
    if (editor && !editor.isDestroyed && isEmpty(editor.state.doc)) editor.commands.setContent(read(held.doc).toJSON() as object, { emitUpdate: true });
    held.release();
    sync.update('post', post.id, { ...(inLang(post, 'title', lang) ? {} : { [langField(post, 'title', lang)]: post.title }), ...catchUp(lang, marks) }, true);
    editor?.commands.focus('start');
  };
  return (
    <p className="translate">
      <button type="button" onClick={() => void from()}>{t('Copy from {language}', { language: languageName(post.lang) })}</button>
      {translator && <button type="button" disabled={translator.busy} onClick={() => translator.ask(t('Translate this post into {language}', { language: languageName(lang) }))}>{translator.busy ? t('Translating') : t('Have {name} translate it', { name: translator.name })}</button>}
    </p>
  );
}

/** Over a translation whose original says something else by now. */
export function FallenBehind({ post, lang, behind, marks }: { post: Post; lang: string; behind: Behind; marks: string }) {
  const { sync } = useWorld();
  const translator = useTranslator(post, lang);
  const places = Math.max(behind.changed.length, behind.gone) + Number(behind.title);
  return (
    <p className="translate" role="status">
      <span>{places ? t('The original has changed in {n} place|The original has changed in {n} places', { n: places }) : t('The original is in another order')}</span>
      {translator && <button type="button" disabled={translator.busy} onClick={() => translator.ask(t('Bring this translation up to date with the original'))}>{translator.busy ? t('Translating') : t('Have {name} update it', { name: translator.name })}</button>}
      <button type="button" onClick={() => sync.update('post', post.id, catchUp(lang, marks))}>{t('It is up to date')}</button>
    </p>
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
