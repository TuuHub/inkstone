// How one text is read out, beside it: each stretch with its sound, what is
// said for it and how, and what is still to be made at what cost.

import { useQuery } from '@tanstack/react-query';
import type { Editor } from '@tiptap/core';
import * as React from 'react';

import { bodyId, inLang, type Post } from '#core/shared/model.ts';
import { partsOf, type Choice, type Reading, type Spoken } from '#core/shared/speech.ts';
import { CUES, type Cue } from '#speech/text.ts';
import { VOICES } from '#speech/voices.ts';
import { t, tongue } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { ask, askAgain, heard } from './answers.ts';
import { api } from './api.ts';
import { showHeard } from './editor/heard.ts';
import { clock, hear, mayHear, quiet, turn, useHearing } from './hearing.ts';
import { useAllows } from './library.tsx';
import { Area, Choose, Line, NoAnswer } from './parts.tsx';
import { go, to } from './route.ts';
import { money, PlayButton, troubleOf } from './Speech.tsx';
import { sure } from '#ui/Over.tsx';
import { Button, say, useLatest } from './ui/ui.tsx';

const failed = () => say(t('Failed, try again'), { bad: true });
type Change = Parameters<typeof api.changeReading>[1];
const CUE_NAMES: [Cue, string][] = [['pause', t('Pause@cue')], ['whisper', t('Whisper')], ['sigh', t('Sigh')], ['laugh', t('Laugh')]];
/** When the text here is ahead of the server's, it is on its way there. */
const LATER = [500, 1200, 2500, 5000];

/** Asks again while the text here says something else than the one that was asked about. */
function useKeepUp(body: string, title: string, editor: Editor | null, choice: Choice | undefined, reading: Reading | undefined): void {
  const [turnNo, setTurn] = React.useState(0);
  React.useEffect(() => {
    if (!editor) return;
    const bump = ({ transaction }: { transaction?: { docChanged: boolean } }) => { if (transaction?.docChanged !== false) setTurn((n) => n + 1); };
    editor.on('update', bump);
    return () => { editor.off('update', bump); };
  }, [editor]);
  const known = useLatest(() => (reading ? JSON.stringify(reading.parts.map(({ source }) => source)) : null));
  const reads = choice?.reads;
  React.useEffect(() => {
    if (!editor || !reads) return;
    const timers = LATER.map((ms) => window.setTimeout(() => {
      if (editor.isDestroyed || JSON.stringify(partsOf(editor.state.doc, title, reads).map(({ source }) => source)) === known()) return;
      askAgain(ask.reading(body));
    }, ms));
    return () => { for (const timer of timers) window.clearTimeout(timer); };
  }, [turnNo, title, editor, reads, body, known]);
}

export function SpeechPanel({ post, lang, editor }: { post: Post; lang: string; editor: Editor | null }) {
  const body = bodyId(post, lang);
  const asked = useQuery(ask.reading(body));
  const setup = useQuery(ask.speech);
  const reading = asked.data;
  const choice = setup.data?.choice;
  const makes = useAllows('publish', post);
  const manages = useAllows('manage', 'all');
  const [open, setOpen] = React.useState<number | null>(null);
  const [styled, setStyled] = React.useState(false);
  /** Pressed to be heard, and not made yet. */
  const [awaited, setAwaited] = React.useState<number | null>(null);
  const hearing = useHearing();
  useKeepUp(body, inLang(post, 'title', lang), editor, choice, reading);
  React.useEffect(() => { setOpen(null); setAwaited(null); return quiet; }, [body]);

  // One after another: what is made is made as it was last said.
  const line = React.useRef<Promise<unknown>>(Promise.resolve());
  const send = useLatest((work: () => Promise<Reading>): Promise<boolean> => {
    const mine = line.current.then(work).then((next) => { void heard(ask.reading(body), next); return true; }, () => { failed(); askAgain(ask.reading(body)); return false; });
    line.current = mine;
    return mine;
  });
  const change = (what: Change) => send(() => api.changeReading(body, what));

  const parts = reading?.parts ?? [];
  const row = hearing.of === body ? 'one' : hearing.of === `all ${body}` ? 'all' : null;
  const at = row ? Number(hearing.list[hearing.index]?.id ?? -1) : -1;
  const sounding = row && hearing.playing ? at : null;
  // The text comes along with what is heard, and else with what is open.
  const shown = sounding !== null ? parts[sounding] : open === null ? undefined : parts[open];
  const block = shown ? shown.block : null;
  React.useEffect(() => { if (editor) showHeard(editor.view, block, true); }, [editor, block]);
  React.useEffect(() => () => { if (editor && !editor.isDestroyed) showHeard(editor.view, null); }, [editor]);

  // Heard as soon as it is there.
  const wanted = awaited === null ? undefined : parts[awaited];
  React.useEffect(() => {
    if (awaited === null || !wanted || !reading) return;
    if (wanted.stand === 'made' && wanted.url) { setAwaited(null); hear(body, [{ id: String(awaited), url: wanted.url, seconds: wanted.seconds }]); } else if (reading.trouble && wanted.stand !== 'making') setAwaited(null);
  }, [awaited, wanted, reading, body]);

  if (!reading || !setup.data) return <div className="speech"><NoAnswer to={asked.data ? setup : asked} /></div>;
  const { ready } = setup.data;
  const { maker, voices } = choice!;
  const { left, making, whole, readers, trouble } = reading;

  const make = async (only?: number) => {
    const again = only !== undefined && parts[only]?.stand === 'made';
    if (only !== undefined) mayHear();
    if (await send(() => api.read(body, only === undefined ? {} : { only: [only], again })) && only !== undefined) setAwaited(only);
  };
  const play = (index: number) => {
    const part = parts[index]!;
    if (sounding === index) quiet();
    else if (part.url) hear(body, [{ id: String(index), url: part.url, seconds: part.seconds }]);
    else void make(index);
  };
  const list = parts.flatMap(({ url, seconds, skip }, index) => (url && !skip ? [{ id: String(index), url, seconds }] : []));
  const total = list.reduce((sum, { seconds }) => sum + seconds, 0);
  const now = row === 'all' ? hearing.list.slice(0, hearing.index).reduce((sum, { seconds }) => sum + seconds, 0) + hearing.at : 0;
  const seek = (to: number) => {
    let index = 0;
    while (index < list.length - 1 && to >= list[index]!.seconds) { to -= list[index]!.seconds; index += 1; }
    hear(`all ${body}`, list, index, to);
  };
  const giveOut = async () => {
    if (!await sure(t('Update the published post?'), t('Update'), t('Readers hear it at once'), undefined, 'main')) return;
    await api.readOut(body).then(({ ok }) => {
      // Not when it was unpublished meanwhile.
      if (ok) say(t('Readers have it now')); else failed();
      askAgain(ask.reading(body));
    }, failed);
  };

  if (!ready && !parts.some(({ url }) => url)) {
    return (
      <div className="speech">
        <div className="speech-none"><p>{t('No speech service is set up')}</p>{manages && <Button kind="plain" onClick={() => go(to.settings('speech'))}>{t('Open settings')}</Button>}</div>
      </div>
    );
  }
  return (
    <div className="speech">
      <div className="speech-top">
        <span data-tip={t('Voice')}><Icon name="mic" />{maker === 'custom'
          ? <Line label={t('Voice')} placeholder={voices.custom} value={reading.voice} onSave={(voice) => void change({ voice })} />
          : <Choose label={t('Voice')} value={reading.voice} options={[['', t('{name} (default)', { name: voices[maker] })], ...VOICES[maker].filter(({ id }) => id !== voices[maker] || id === reading.voice).map(({ id, tone }): [string, string] => [id, t('{name}, {tone}', { name: id, tone: t(`${tone}@voice`) })])]} onChange={(voice) => void change({ voice })} />}</span>
        <Button icon="gear" label={t('Style of this post')} aria-expanded={styled} data-set={reading.style ? '' : undefined} onClick={() => setStyled(!styled)} />
      </div>
      {styled && <div className="speech-style"><Kept lines label={t('Style of this post')} placeholder={choice!.style || t('Style of this post')} value={reading.style} onSave={(style) => void change({ style })} /></div>}
      <ol className="speech-parts">
        {parts.map((part, index) => (
          <Piece
            key={`${index}:${part.block}`}
            part={part}
            lang={lang}
            open={open === index}
            on={sounding === index}
            awaited={awaited === index}
            makes={makes && ready}
            onOpen={() => setOpen(open === index ? null : index)}
            onPlay={() => play(index)}
            onMake={() => void make(index)}
            onChange={(what) => void change({ part: { at: index, source: part.source, ...what } })}
          />
        ))}
        {!parts.length && <li className="speech-none"><p>{t('Nothing to read yet')}</p></li>}
      </ol>
      <div className="speech-foot">
        {list.length > 0 && (
          <div className="speech-all">
            <PlayButton on={row === 'all' && hearing.playing} label={t('Play all')} onPress={() => (row === 'all' ? turn() : seek(0))} />
            <input type="range" className="slide" aria-label={t('Position')} aria-valuetext={clock(now)} min={0} max={total} step={0.1} value={Math.min(now, total)} style={{ '--done': `${total ? now / total * 100 : 0}%` } as React.CSSProperties} onChange={(event) => seek(Number(event.target.value))} />
            <span>{row === 'all' ? `${clock(now)} / ${clock(total)}` : clock(total)}</span>
          </div>
        )}
        {trouble && !making && <p className="speech-bad" role="alert">{troubleOf(trouble)}{trouble.kind === 'missing' || trouble.kind === 'key' || trouble.kind === 'limit' ? manages && <button type="button" onClick={() => go(to.settings('speech'))}>{t('Open settings')}</button> : trouble.kind === 'full' && !left.parts && makes ? <button type="button" onClick={() => void make()}>{t('Try again')}</button> : null}</p>}
        {(left.parts > 0 || making > 0) && (
          <div className="speech-left">
            <span>{making ? t('Generating, {n} left', { n: Math.max(making, left.parts) }) : <>{t('About {time}', { time: left.seconds < 60 ? t('{n} s', { n: Math.max(1, Math.round(left.seconds)) }) : t('{n} min', { n: Math.round(left.seconds / 30) / 2 }) })}{left.cost !== null && t(', {cost}', { cost: money(left.cost) })}</>}</span>
            {makes && ready && <Button kind="main" icon="wave" disabled={making > 0} onClick={() => void make()}>{making ? t('Generating') : t('Generate')}</Button>}
          </div>
        )}
        {!left.parts && !making && whole && makes && (readers === 'none' || readers === 'other') && (
          <div className="speech-left"><span>{readers === 'none' ? t('Not in the published post yet') : t('The published post has an earlier reading')}</span><Button kind="main" onClick={() => void giveOut()}>{t('Update post')}</Button></div>
        )}
      </div>
    </div>
  );
}

/** Text that is sent a moment after the last key. */
function Kept({ value, onSave, ref, ...rest }: { value: string; onSave: (value: string) => void } & Omit<React.ComponentProps<typeof Area>, 'value' | 'onChange' | 'onBlur'>) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const save = useLatest(() => { if (draft !== null && draft !== value) onSave(draft); });
  React.useEffect(() => {
    if (draft === null) return;
    if (draft === value) { setDraft(null); return; }
    const timer = window.setTimeout(save, 800);
    return () => window.clearTimeout(timer);
  }, [draft, value, save]);
  // Closed in the middle of it.
  React.useEffect(() => save, [save]);
  return <Area {...rest} ref={ref} className="field" value={draft ?? value} onChange={setDraft} onBlur={save} />;
}

function Piece({ part, lang, open, on, awaited, makes, onOpen, onPlay, onMake, onChange }: {
  part: Spoken; lang: string; open: boolean; on: boolean; awaited: boolean; makes: boolean;
  onOpen: () => void; onPlay: () => void; onMake: () => void; onChange: (what: Omit<NonNullable<Change['part']>, 'at' | 'source'>) => void;
}) {
  const { source, own, behind, style, skip, stand, url, seconds } = part;
  const row = React.useRef<HTMLLIElement>(null);
  const field = React.useRef<HTMLTextAreaElement>(null);
  React.useEffect(() => { if (on) row.current?.scrollIntoView({ block: 'nearest' }); }, [on]);
  const busy = stand === 'making' || awaited;
  const state = skip ? t('Skipped') : busy ? t('Generating') : stand === 'made' ? clock(Math.max(1, Math.round(seconds))) : stand === 'old' ? t('Outdated') : null;
  const put = (cue: Cue) => {
    const element = field.current!;
    const word = `[${CUES[cue][tongue === 'zh' || lang.startsWith('zh') ? 0 : 1]}]`;
    const { selectionStart: from, selectionEnd: to, value } = element;
    element.focus();
    element.setSelectionRange(from, to);
    // By way of the browser, so that it can be undone like anything typed.
    if (!document.execCommand('insertText', false, word)) onChange({ own: value.slice(0, from) + word + value.slice(to) });
  };
  return (
    <li ref={row} data-open={open || undefined} data-on={on || undefined} data-skip={skip || undefined} data-stand={stand}>
      <div className="speech-row">
        <button type="button" className="speech-text" lang={lang} aria-expanded={open} onClick={onOpen}><span>{own ?? source}</span></button>
        <span className="speech-end">
          {state && <small>{state}</small>}
          <PlayButton on={on} busy={busy} disabled={!url && !makes} label={url ? t('Play') : t('Generate and play')} onPress={onPlay} />
        </span>
      </div>
      {open && (
        <div className="speech-more">
          <Kept ref={field} lines label={t('Spoken text')} lang={lang} value={own ?? source} onSave={(next) => onChange({ own: next.trim() && next !== source ? next : null })} />
          {behind && <p className="speech-behind">{t('The post was changed here')}</p>}
          <div className="pills">
            {CUE_NAMES.map(([cue, name]) => <button key={cue} type="button" className="pill" onPointerDown={(event) => event.preventDefault()} onClick={() => put(cue)}>{name}</button>)}
            {own !== null && <button type="button" className="pill pill-bare" onClick={() => onChange({ own: null })}>{t('Use the post’s text')}</button>}
          </div>
          <Kept label={t('Style of this paragraph')} placeholder={t('Style of this paragraph')} value={style} onSave={(next) => onChange({ style: next })} />
          <div className="speech-do">
            <Button onClick={() => onChange({ skip: !skip })}>{skip ? t('Read this paragraph') : t('Skip this paragraph')}</Button>
            {makes && !skip && <Button kind="plain" disabled={busy} onClick={() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); onMake(); }}>{busy ? t('Generating') : stand === 'made' ? t('Regenerate') : t('Generate')}</Button>}
          </div>
        </div>
      )}
    </li>
  );
}
