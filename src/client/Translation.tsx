// A text in another language than its own: how it begins, and how it keeps up with its original.

import type { Editor } from '@tiptap/core';
import * as React from 'react';

import type { ModelTrouble } from '#core/shared/models.ts';
import { madeFrom, MODEL, type Behind } from '#core/shared/behind.ts';
import { isEmpty } from '#core/shared/checks.ts';
import { bodyId, inLang, langField, type Post } from '#core/shared/model.ts';
import { listed, t } from '#core/shared/words.ts';
import { limited } from '#core/shared/limit.ts';
import { api, Refused } from './api.ts';
import { modelTrouble, needsOwner } from './settings/Ai.tsx';
import { languageName, titleOf, useAgents, useText, useWorld, type Reading, type World } from './library.tsx';
import { ByMark } from './Marks.tsx';
import { offers, take, useThreads, type Thread } from './Margin.tsx';
import { Looks } from './parts.tsx';
import { go, to } from './route.ts';
import type { SlashItem } from './editor/Slash.tsx';
import { Button, Icon, NARROW, say, useLatest, useMedia } from './ui/ui.tsx';

/** From now on it is held against the original as it is now. */
export const catchUp = (lang: string, marks: string) => ({ [`madeFrom:${lang}`]: marks });

/** What the suggestions of the model beside a text were made from, by the text, as long as this page is open. */
const madeOf = new Map<string, string>();

/** The texts the model is at. It goes on while somebody looks at another one, so no page has it to itself. */
let going: ReadonlySet<string> = new Set();
const hears = new Set<() => void>();
const hear = (one: () => void) => { hears.add(one); return () => { hears.delete(one); }; };
const setGoing = (next: Iterable<string>) => { going = new Set(next); for (const one of hears) one(); };
export const useGoing = () => React.useSyncExternalStore(hear, () => going);

/** Whom to ask: an agent, of whom whoever listens hears of it at once, or else the model the server was given. */
export interface Helper { name: string; isAgent: boolean }
export function useHelper(post: Post): Helper | null {
  const { library } = useWorld();
  const agents = useAgents(post);
  const agent = agents.find(({ listens }) => listens) ?? agents[0];
  return agent ? { name: agent.name, isAgent: true } : library.asks ? { name: MODEL, isAgent: false } : null;
}

/** The agent that was asked about all of a text and has not answered. */
export const waitsFor = (threads: Thread[]): string | null => threads.find(({ first, answers }) => first.asks && !first.quote && !answers.length)?.first.asks ?? null;

/** A server has other things to do too, and so has the model. */
const AT_ONCE = 3;

/** Has these languages written, or brought up to date. */
export function begin(world: World, post: Post, { name, isAgent }: Helper, langs: string[], isNew: (lang: string) => boolean): void {
  if (isAgent) {
    for (const lang of langs) world.sync.createRemark({ post: post.id, body: bodyId(post, lang), text: isNew(lang) ? t('Translate this post into {language}', { language: languageName(lang) }) : t('Bring this translation up to date with the original'), asks: name });
  } else void translate(world, post, langs.filter((lang) => !going.has(bodyId(post, lang))));
}

async function translate(world: World, post: Post, langs: string[]): Promise<void> {
  const { sync } = world;
  const written: string[] = [];
  const suggested: string[] = [];
  const failed: string[] = [];
  let why: ModelTrouble | undefined;
  const same = new Map<string, string>();
  let long = false;
  const one = async (lang: string) => {
    const body = bodyId(post, lang);
    try {
      const made = await api.translate(post.id, lang);
      if (made.done === 'written') written.push(lang);
      else if (!made.places) same.set(lang, made.marks);
      else { suggested.push(lang); madeOf.set(body, made.marks); }
    } catch (error) {
      const status = error instanceof Refused ? error.status : 0;
      // Somebody has begun to write meanwhile, and that is there to be seen.
      if (status === 413) long = true;
      else if (status !== 409) {
        failed.push(lang);
        why ??= error instanceof Refused ? (error.data as { why?: ModelTrouble }).why : undefined;
      }
    } finally {
      setGoing([...going].filter((other) => other !== body));
    }
  };
  setGoing([...going, ...langs.map((lang) => bodyId(post, lang))]);
  // Also that the letter is gone that opened the menu this was chosen in: with that in it, the text is not an empty one.
  await sync.handedOver();
  await limited(AT_ONCE).map(langs, one);
  const several = langs.length > 1;
  const named = (all: string[]) => listed(all.map(languageName));
  if (several && written.length) say(t('Translated: {languages}', { languages: named(written) }));
  if (several && suggested.length) say(t('Suggestions are there: {languages}', { languages: named(suggested) }));
  if (same.size) say(several ? t('Nothing to change: {languages}', { languages: named([...same.keys()]) }) : t('It found nothing to change'), { action: { label: t('Mark as up to date'), run: () => sync.update('post', post.id, Object.assign({}, ...[...same].map(([lang, marks]) => catchUp(lang, marks)))) } });
  if (long) say(t('This post is too long for that'), { bad: true });
  if (failed.length) {
    // What is wrong with the service is the same in every language.
    const action = why && needsOwner(why) ? (world.library.owner ? { label: t('Open settings'), run: () => go(to.settings('ai')) } : undefined) : { label: t('Try again'), run: () => void translate(world, post, failed) };
    say(why ? modelTrouble(why) : several ? t('No answer: {languages}', { languages: named(failed) }) : t('No answer, try again'), { bad: true, ...(action && (why || several) ? { action } : {}) });
  }
}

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

function useTranslator(post: Post, lang: string, isNew: boolean): Translator | null {
  const world = useWorld();
  const helper = useHelper(post);
  const body = bodyId(post, lang);
  const threads = useThreads(body);
  const isGoing = useGoing().has(body);
  const offered = threads.filter((thread) => thread.first.by === MODEL && offers(thread));
  // Whoever comes meanwhile is not the one who is at it.
  if (isGoing) return { name: MODEL, busy: true, own: true, offered, ask: () => undefined };
  if (!helper) return offered.length ? { name: MODEL, busy: false, own: true, offered, ask: () => undefined } : null;
  const asked = helper.isAgent ? waitsFor(threads) : null;
  return { name: asked ?? helper.name, busy: asked !== null, own: !helper.isAgent, offered, ask: () => begin(world, post, helper, [lang], () => isNew) };
}

/** What a page has of it: what the empty text offers, whether its words are on their way, and what is said at the foot. */
export interface Translating { hint?: string; starts?: SlashItem[]; comes: boolean; bar: React.ReactElement | null }

export function useTranslating({ post, lang, editor, reading, writes }: { post: Post; lang: string; editor: Editor | null; reading: Reading; writes: boolean }): Translating {
  const { sync, read, library } = useWorld();
  const { marks, texts } = reading;
  const info = texts[lang];
  const body = bodyId(post, lang);
  const translator = useTranslator(post, lang, Boolean(info?.empty));
  const offered = translator?.offered.length ?? 0;
  // Once somebody has said yes or no to each, it says what the original said when they were made.
  const had = React.useRef({ body, offered });
  React.useEffect(() => {
    if (had.current.body === body && had.current.offered && !offered) {
      const made = madeOf.get(body);
      madeOf.delete(body);
      if (made) sync.update('post', post.id, catchUp(lang, made));
    }
    had.current = { body, offered };
  }, [body, offered, lang, post.id, sync]);
  const ask = useLatest(() => translator?.ask());
  const copy = useLatest(async (into: Editor) => {
    const held = sync.open(post.id);
    await held.ready;
    // Somebody may have begun to write while it was on its way.
    if (!into.isDestroyed && isEmpty(into.state.doc)) into.commands.setContent(read(held.doc).toJSON() as object, { emitUpdate: true });
    held.release();
    sync.update('post', post.id, { ...(inLang(post, 'title', lang) ? {} : { [langField(post, 'title', lang)]: post.title }), ...catchUp(lang, marks) }, true);
    into.commands.focus('start');
  });
  const isOn = writes && lang !== post.lang;
  // Nobody is there to ask, and whoever is here could change that.
  const lacks = isOn && !translator && library.owner && !library.demo;
  const asks = isOn && translator && !translator.busy ? translator.name : null;
  const from = languageName(post.lang);
  const starts = React.useMemo((): SlashItem[] | undefined => (isOn ? [
    ...(asks ? [{ id: 'translate', label: t('Have {name} translate it', { name: asks }), words: ['translate', 'ai', 'fanyi', 'fy', '翻译'], icon: <Icon name="tongue" />, run: () => ask() }] : []),
    ...(lacks ? [{ id: 'set-up-ai', label: t('Set up AI translation'), words: ['translate', 'ai', 'fanyi', 'fy', '翻译'], icon: <Icon name="tongue" />, run: () => go(to.settings('ai')) }] : []),
    { id: 'copy-original', label: t('Copy from {language}', { language: from }), words: ['copy', 'original', 'fuzhi', 'fz', 'yuanwen', 'yw', '复制', '原文'], icon: <Icon name="copy" />, run: (into) => void copy(into) },
  ] : undefined), [isOn, asks, lacks, from, ask, copy]);
  const comes = Boolean(isOn && info?.empty && translator?.own && translator.busy);
  useHeld(editor, comes);
  if (!isOn) return { comes: false, bar: null };
  return {
    starts, comes,
    hint: asks ? t('Write, or press / to have {name} translate it', { name: asks }) : t('Write, or press / to copy from {language}', { language: from }),
    bar: info && ((info.empty && translator?.busy) || (!info.empty && info.behind)) ? <Bar key={body} {...{ post, lang, editor, marks, translator }} behind={info.empty ? null : info.behind ?? null} /> : null,
  };
}

/** What is out of sight loses the caret, and the next letters would go nowhere. Whoever had it there has it there again. */
function useHeld(editor: Editor | null, away: boolean): void {
  React.useLayoutEffect(() => {
    if (!away || !editor?.view.hasFocus()) return undefined;
    return () => {
      const at = document.activeElement;
      // With a finger nobody writes before the keyboard is there, and that comes with a tap.
      if (!editor.isDestroyed && (!at || at === document.body || at === editor.view.dom) && !matchMedia('(pointer: coarse)').matches) editor.view.focus();
    };
  }, [editor, away]);
}

/** Where the words will be. It takes a while, and there is nothing to write in until they are there. */
export const Comes = () => <div className="translate-comes prose coming" aria-hidden="true"><p><i /><i /><i /></p><p><i /><i /></p></div>;

/** At the foot of a translation, where what waits for somebody always stands: that it is being written, that its original says something else by now, or that suggestions are there. */
function Bar({ post, lang, editor, behind, marks, translator }: { post: Post; lang: string; editor: Editor | null; /** Null while nothing is written yet. */ behind: Behind | null; marks: string; translator: Translator | null }) {
  const world = useWorld();
  const narrow = useMedia(NARROW);
  const [open, setOpen] = React.useState(false);
  const offered = translator?.offered ?? [];
  const bar = (inside: React.ReactNode) => <div className="agent-bar" role="region" aria-label={t('Translation')}>{inside}</div>;
  const line = (mark: React.ReactNode, words: string) => <>{mark}<div className="agent-said" role="status"><p>{words}</p></div></>;

  if (offered.length) return bar(
    <>
      {line(<ByMark by={MODEL} size={narrow ? 24 : 34} />, t('{name} suggests {n} change|{name} suggests {n} changes', { name: MODEL, n: offered.length }))}
      {/* They can be here before the word of what they were made from is. */}
      <Button kind="plain" disabled={!editor || translator?.busy} onClick={() => take(world, editor, offered)}>{t('Accept all')}</Button>
    </>,
  );
  if (translator?.busy && (translator.own || !behind)) return bar(line(<ByMark by={translator.name} size={narrow ? 24 : 34} />, translator.own ? t('{name} is translating', { name: translator.name }) : t('Waiting for {name}', { name: translator.name })));
  if (!behind) return null;

  const places = Math.max(behind.changed.length, behind.gone) + Number(behind.title);
  const said = places ? t('The original has changed in {n} place|The original has changed in {n} places', { n: places }) : t('The original is in another order');
  // On a phone what is done about it comes once it has been seen.
  const late = places ? 'agent-decide' : undefined;
  const decide = (
    <>
      <Button className={late} kind={translator && !translator.busy ? 'plain' : 'main'} onClick={() => world.sync.update('post', post.id, catchUp(lang, marks))}>{t('Mark as up to date')}</Button>
      {translator && !translator.busy && <Button className={late} kind="main" onClick={() => { setOpen(false); translator.ask(); }}>{t('Have {name} update it', { name: translator.name })}</Button>}
    </>
  );
  const waits = translator?.busy ? t('Waiting for {name}', { name: translator.name }) : null;
  if (!open) return bar(
    <>
      {places > 0
        ? <Looks mark={<Icon name="tongue" />} words={said} made={waits} onOpen={() => setOpen(true)} />
        : <><Icon name="tongue" /><div className="agent-said"><p>{said}</p>{waits && <p data-whole>{waits}</p>}</div></>}
      {decide}
    </>,
  );
  return (
    <div className="agent-bar agent-open" role="region" aria-label={t('Translation')}>
      <p className="translate-said">{said}</p>
      <Changed post={post} behind={behind} />
      <div className="part-foot"><Button onClick={() => setOpen(false)}>{t('Collapse')}</Button><i className="part-apart" />{decide}</div>
    </div>
  );
}

/** What the original says now where it is not what it was. What it said before is not kept beside the translation. */
function Changed({ post, behind }: { post: Post; behind: Behind }) {
  const { read } = useWorld();
  const text = useText(post.id);
  const node = text && read(text.doc);
  const gone = behind.gone - behind.changed.length;
  return (
    <ul className="parts scroll translate-changed" lang={post.lang}>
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
