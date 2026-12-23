// How texts are read out: by which service, in what voice and manner, and what
// of them. The key goes to the server and is never shown again.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { READS, type Choice, type SpeechSettings, type Trouble } from '#core/shared/speech.ts';
import { LINES, VOICES, type Maker } from '#speech/voices.ts';
import { t } from '#core/shared/words.ts';
import { answers, ask, heard } from './answers.ts';
import { api, Refused } from './api.ts';
import { hear, mayHear, quiet, useHearing } from './hearing.ts';
import { Icon, type IconName } from '#ui/icons.tsx';
import { Area, Choose, ChooseAny, Group, Line, NoAnswer, SetRow as Row } from './parts.tsx';
import { Pic, Pics, SwitchRow } from './settings/parts.tsx';
import { Button, say } from './ui/ui.tsx';

const failed = () => say(t('That did not work, try again'), { bad: true });
const FEW = 6;

/** In words, with what the service itself said about it. */
export function troubleOf({ kind, said }: Trouble): string {
  const words = {
    key: t('The service rejected the API token'), missing: t('No speech service is set up'), limit: t('The monthly limit is reached'), busy: t('The service is busy. Try again later'),
    inside: t('This address is inside the server’s own network'), unreachable: t('The speech service does not answer'), strayed: t('The reading differs from the text. Try again'), demo: t('The demo only has readings made in advance. With a speech service of your own, any text can be read'), other: t('The speech could not be generated'),
  }[kind];
  return said ? t('{what}: {why}', { what: words, why: said }) : words;
}
export function refusalOf(error: unknown): string {
  const trouble = error instanceof Refused ? (error.data as { trouble?: Trouble }).trouble : undefined;
  return trouble ? troubleOf(trouble) : t('That did not work, try again');
}

const GEMINI = 'M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z';
const OPENAI = 'M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z';
const Mark = ({ of }: { of: string }) => <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path fillRule="evenodd" d={of} /></svg>;
const SERVICES: [Maker, string, React.ReactElement][] = [
  ['gemini', 'Gemini', <Mark of={GEMINI} />], ['openai', 'OpenAI', <Mark of={OPENAI} />], ['custom', t('Custom@service'), <Icon name="link" size={20} />],
];
export const READ_NAMES: Record<(typeof READS)[number], [string, IconName]> = {
  title: [t('Title'), 'letter'], captions: [t('Captions'), 'image'], notes: [t('Footnotes'), 'footnote'], tables: [t('Tables'), 'table'], code: [t('Code'), 'code'],
};
/** Somewhere to begin from. */
const MANNERS: [string, string][] = [
  [t('Calm@style'), t('Calm in tone and unhurried, with short pauses between sentences.')],
  [t('Friendly@style'), t('Warm and natural at a moderate pace, as if talking with a friend.')],
  [t('Storytelling@style'), t('In a low, gentle voice, the way a story is told.')],
  [t('News@style'), t('Clearly articulated, slightly fast, neutral in tone.')],
];

/** Sent one after another, so that the last word is the last to arrive. */
let sending: Promise<unknown> = Promise.resolve();
function choose(set: Partial<{ [Key in keyof Choice]: Choice[Key] extends Record<string, unknown> ? Partial<Choice[Key]> : Choice[Key] }>): Promise<boolean> {
  answers.setQueryData<SpeechSettings>(ask.speech.queryKey, (known) => {
    if (!known) return known;
    const { choice } = known;
    return { ...known, choice: { ...choice, ...set, models: { ...choice.models, ...set.models }, voices: { ...choice.voices, ...set.voices }, reads: { ...choice.reads, ...set.reads } } as Choice };
  });
  const mine: Promise<boolean> = sending.then(() => api.chooseSpeech(set)).then((next) => { if (sending === mine) void heard(ask.speech, next); return true; }, (error: unknown) => {
    say(error instanceof Refused && error.data.error === 'inside' ? troubleOf({ kind: 'inside' }) : t('That did not work, try again'), { bad: true });
    void answers.invalidateQueries({ queryKey: ask.speech.queryKey });
    return false;
  });
  sending = mine;
  return mine;
}

/** Plays, or stops what it plays. */
export function PlayButton({ on, label, busy, disabled, onPress }: { on: boolean; label: string; busy?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <button type="button" className="round" data-on={on || undefined} data-busy={busy || undefined} aria-label={on ? t('Stop@sound') : label} disabled={disabled || busy} onClick={onPress}>
      {on ? <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="3.500" y="2.500" width="3.500" height="11" rx="1" /><rect x="9" y="2.500" width="3.500" height="11" rx="1" /></svg>
        : <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M5 3.200v9.600c0 .6.650.950 1.150.620l7-4.800a.75.75 0 0 0 0-1.240l-7-4.800A.75.75 0 0 0 5 3.200Z" /></svg>}
    </button>
  );
}

// --- The service -----------------------------------------------------------------------

function Service({ settings: { choice, keys, owner, models: { lines, fixed } } }: { settings: SpeechSettings }) {
  const { maker, models, voices, address } = choice;
  const options: [string, string][] = [
    ...LINES[maker].map(({ id, name }): [string, string] => [id, t('{name}, latest', { name })]),
    ...[...new Set(models[maker] && !LINES[maker].some(({ id }) => id === models[maker]) ? [...fixed, models[maker]] : fixed)].map((id): [string, string] => [id, id]),
  ];
  /** The version alone: the name stands beside it. */
  const now = lines.find(({ id }) => id === models[maker])?.now.match(/\d+(?:\.\d+)?/u)?.[0];
  return (
    <Group name={t('Speech service')} bare>
      {owner && (
        <Pics label={t('Speech service')} inRow={3} tall={72}>
          {SERVICES.map(([id, name, mark]) => <Pic key={id} name={name} on={maker === id} onPick={() => void choose({ maker: id })}>{mark}</Pic>)}
        </Pics>
      )}
      <div className="set-box">
      {!owner && <Row icon="wave" name={t('Speech service')}><span className="set-aside">{SERVICES.find(([id]) => id === maker)![1]}</span></Row>}
      {maker === 'custom' && owner && (
        <Row icon="link" name="Base URL">
          <Line
            label="Base URL" placeholder="https://example.com/v1" value={address}
            check={(text) => { const url = text && !/^https?:/iu.test(text) ? `https://${text}` : text; return !url || URL.canParse(url) ? { good: url } : { bad: t('Not an address') }; }}
            onSave={(next) => void choose({ address: next })}
          />
        </Row>
      )}
      {owner && <Key key={maker} maker={maker} there={keys[maker]} />}
      <Row icon="block" name={t('Model')}>
        {maker === 'custom'
          ? <Line label={t('Model')} placeholder="tts-1" value={models.custom} onSave={(custom) => void choose({ models: { custom } })} />
          : <>{now && <span className="set-aside">{now}</span>}<Choose label={t('Model')} value={models[maker]} options={options} onChange={(id) => void choose({ models: { [maker]: id } })} /></>}
      </Row>
      {maker === 'custom' && <Row icon="mic" name={t('Voice')}><Line label={t('Voice')} placeholder="alloy" value={voices.custom} onSave={(custom) => void choose({ voices: { custom } })} /></Row>}
      </div>
    </Group>
  );
}

function Key({ maker, there }: { maker: Maker; there: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [key, setKey] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const save = (next: string) => {
    setBusy(true);
    api.setSpeechKey(maker, next).then((now) => { void heard(ask.speech, now); setKey(''); setOpen(false); }, (error: unknown) => (error instanceof Refused && error.data.error === 'demo' ? say(t('The demo keeps no API tokens'), { bad: true }) : failed())).finally(() => setBusy(false));
  };
  return (
    <Row icon="key" name="API Token">
      {there && !open ? (
        <>
          <span className="set-aside">{t('Set@key')}</span>
          <Button kind="plain" onClick={() => setOpen(true)}>{t('Replace')}</Button>
          <Button icon="trash" label={t('Delete')} disabled={busy} onClick={() => save('')} />
        </>
      ) : (
        <form className="set-token" onSubmit={(event) => { event.preventDefault(); if (key.trim()) save(key.trim()); }}>
          <input className="field" type="password" autoComplete="off" autoFocus={open} aria-label="API Token" placeholder={maker === 'custom' ? t('Optional@key') : t('Enter API token')} value={key} onChange={(event) => setKey(event.target.value)} />
          {(key || !there) && <Button kind={key.trim() ? 'main' : 'plain'} type="submit" disabled={busy || !key.trim()}>{t('Save')}</Button>}
          {there && !key && <Button onClick={() => setOpen(false)}>{t('Cancel')}</Button>}
        </form>
      )}
    </Row>
  );
}

// --- How it sounds -----------------------------------------------------------------------

function Sound({ settings: { choice, tries, ready } }: { settings: SpeechSettings }) {
  const { maker, voices } = choice;
  const [style, setStyle] = React.useState<string | null>(null);
  const [line, setLine] = React.useState(() => t('Every drop of rain is a million times of not having missed each other.'));
  const [busy, setBusy] = React.useState('');
  const [all, setAll] = React.useState(false);
  const { of, list, playing } = useHearing();
  const heardNow = of === 'tries' && playing ? list[0]?.id : null;
  const shown = style ?? choice.style;
  const saveStyle = React.useCallback((next: string) => void choose({ style: next }).then(() => setStyle((now) => (now === next ? null : now))), []);
  React.useEffect(() => {
    if (style === null) return;
    const timer = window.setTimeout(() => saveStyle(style), 700);
    return () => window.clearTimeout(timer);
  }, [style, saveStyle]);
  React.useEffect(() => quiet, []);

  const play = (id: string, url: string, seconds: number) => (heardNow === id ? quiet() : hear('tries', [{ id, url, seconds }]));
  const attempt = async (id: string, voice: string) => {
    if (heardNow === id) { quiet(); return; }
    if (!ready) { say(troubleOf({ kind: 'missing' }), { bad: true }); return; }
    if (!line.trim()) return;
    mayHear();
    setBusy(id);
    try {
      await api.trySpeech({ text: line.trim(), voice, style: shown });
      const next = await api.speech();
      void heard(ask.speech, next);
      const made = next.tries[0];
      if (made) hear('tries', [{ id, url: made.url, seconds: made.seconds }]);
    } catch (error) {
      quiet();
      say(refusalOf(error), { bad: true });
    } finally {
      setBusy('');
    }
  };

  const known = VOICES[maker];
  const mine = known.findIndex(({ id }) => id === voices[maker]);
  const few = mine >= FEW ? [...known.slice(0, FEW - 1), known[mine]!] : known.slice(0, FEW);
  return (
    <>
      {known.length > 0 && (
        <Group name={t('Voice')} bare tail={<Button aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('Collapse') : t('All voices')}</Button>}>
          <div className="voices">
            {(all ? known : few).map(({ id, tone }) => (
              <div key={id} className="voice" data-on={voices[maker] === id || undefined}>
                <PlayButton on={heardNow === `voice ${id}`} busy={busy === `voice ${id}`} label={t('Preview {name}', { name: id })} onPress={() => void attempt(`voice ${id}`, id)} />
                <button type="button" aria-pressed={voices[maker] === id} onClick={() => void choose({ voices: { [maker]: id } })}><b>{id}</b><small>{t(`${tone}@voice`)}</small></button>
              </div>
            ))}
          </div>
        </Group>
      )}
      <Group name={t('Reading style')}>
        <div className="manner">
          <Area lines label={t('Reading style')} placeholder={t('For example: {what}', { what: MANNERS[0]![1] })} value={shown} onChange={(next) => setStyle(next.slice(0, 2000))} onBlur={() => { if (style !== null) saveStyle(style); }} />
          <div className="pills">{MANNERS.map(([name, words]) => <button key={name} type="button" className="pill" aria-pressed={shown === words} onClick={() => setStyle(shown === words ? '' : words)}>{name}</button>)}</div>
          <div className="manner-try">
            <input aria-label={t('Preview text')} maxLength={500} value={line} onChange={(event) => setLine(event.target.value)} />
            <Button kind="plain" icon={heardNow === 'line' ? 'pause' : 'play'} disabled={busy !== ''} onClick={() => void attempt('line', voices[maker])}>{busy === 'line' ? t('Generating') : heardNow === 'line' ? t('Stop@sound') : t('Preview@speech')}</Button>
          </div>
        </div>
      </Group>
      {tries.length > 0 && (
        <Group name={t('Recent previews')}>
          <ul className="tries">
            {tries.slice(0, 8).map((one) => (
              <li key={one.id}>
                <PlayButton on={heardNow === `try ${one.id}`} label={t('Play')} onPress={() => play(`try ${one.id}`, one.url, one.seconds)} />
                <span><b>{one.style || t('No style')}</b><small>{one.voice}</small></span>
                <Button kind="plain" onClick={() => { setStyle(one.style); if (maker === 'custom' || known.some(({ id }) => id === one.voice)) void choose({ voices: { [maker]: one.voice } }); }}>{t('Use@try')}</Button>
                <Button icon="close" label={t('Delete')} onClick={() => { if (heardNow === `try ${one.id}`) quiet(); void api.dropTry(one.id).then(() => answers.invalidateQueries({ queryKey: ask.speech.queryKey }), failed); }} />
              </li>
            ))}
          </ul>
        </Group>
      )}
    </>
  );
}

function Says({ says }: { says: Choice['says'] }) {
  /** One that is only half written stays here until it has a word. */
  const [added, setAdded] = React.useState<[string, string] | null>(null);
  const rows = added ? [...says, added] : says;
  const save = (at: number, pair: [string, string]) => {
    const isNew = at === says.length;
    if (!pair[0]) { if (isNew) setAdded(pair); else void choose({ says: says.filter((_, other) => other !== at) }); return; }
    if (isNew) { if (!pair[1]) { setAdded(pair); return; } setAdded(null); }
    void choose({ says: isNew ? [...says, pair] : says.map((other, index) => (index === at ? pair : other)) });
  };
  return (
    <Group name={t('Pronunciation')} bare={!rows.length} tail={<Button icon="plus" disabled={added !== null} onClick={() => setAdded(['', ''])}>{t('Add')}</Button>}>
      {rows.map(([written, spoken], at) => (
        <div key={at === says.length ? 'new' : `${written} ${at}`} className="say">
          <Line label={t('Written')} placeholder={t('Written')} value={written} autoFocus={at === says.length && !written} onSave={(next) => save(at, [next.slice(0, 200), spoken])} />
          <Icon name="to" size={14} />
          <Line label={t('Pronounced')} placeholder={t('Pronounced')} value={spoken} onSave={(next) => save(at, [written, next.slice(0, 200)])} />
          <Button icon="close" label={t('Delete')} onClick={() => (at === says.length ? setAdded(null) : void choose({ says: says.filter((_, other) => other !== at) }))} />
        </div>
      ))}
    </Group>
  );
}

export function SpeechPage() {
  const asked = useQuery(ask.speech);
  const settings = asked.data;
  if (!settings) return <NoAnswer to={asked} />;
  const { choice: { says, reads, auto, player, limit }, spent } = settings;
  return (
    <>
      <Service settings={settings} />
      <Sound settings={settings} />
      <Says says={says} />
      <Group name={t('Publishing')}>
        <Row icon="book" name={t('What is read')}><ChooseAny label={t('What is read')} on={reads} always={t('Text')} options={READS.map((id) => [id, ...READ_NAMES[id]] as const)} onChange={(id, on) => void choose({ reads: { [id]: on } })} /></Row>
        <SwitchRow icon="bolt" name={t('Generate on publishing')} on={auto} onChange={(on) => void choose({ auto: on })} />
        <Row icon="frame" name={t('Player')}><Choose label={t('Player')} value={player} options={[['start', t('Start of the post')], ['site', t('Set by the theme')]]} onChange={(next) => void choose({ player: next })} /></Row>
      </Group>
      <Group name={t('Usage')}>
        <Row icon="chart" name={t('This month')}><span className="set-aside">{t('{n} minute|{n} minutes', { n: Math.round(spent.seconds / 6) / 10 })}{spent.cost > 0 && t(', {cost}', { cost: money(spent.cost) })}</span></Row>
        <Row icon="gauge" name={t('Monthly limit')}>
          <Line
            label={t('Monthly limit')} placeholder={t('Unlimited')} value={limit ? money(limit) : ''}
            check={(text) => { const n = Number(text.replace(/[$\s,]/gu, '')); return Number.isFinite(n) && n >= 0 && n <= 100_000 ? { good: n ? money(n) : '' } : { bad: t('Not an amount') }; }}
            onSave={(text) => void choose({ limit: Number(text.replace(/[$,]/gu, '')) })}
          />
        </Row>
      </Group>
    </>
  );
}

export const money = (dollars: number): string => `$${(dollars > 0 ? Math.max(0.01, dollars) : 0).toFixed(2)}`;
