// How it is to write here, with a text above that shows it at once, and what a
// new post begins with.

import * as React from 'react';

import { hasSteps, isLent, type Font } from '#core/shared/model.ts';
import { LEADINGS, SIZES, textSize, type Prefs } from '#core/shared/prefs.ts';
import { sentence, t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { allows, languageName, ownName, useSettings, useWorld } from '../library.tsx';
import { FONT_NAMES, loadFace } from '../look.ts';
import { Choose, ChooseAny, Group, SetRow as Row, Tabs } from '../parts.tsx';
import { prefer, setTextSize, usePrefs } from '../prefs.ts';
import { SpaceIcon, spaceName, useSpaces } from '../spaces.tsx';
import { KIND } from '../screen.ts';
import { canKeep, clearsSoon, setOffline, useOfflineMode } from '../sync/offline.ts';
import { Button, Pic, Picker, Pics, Pop, Slide, SwitchRow } from '../ui/ui.tsx';
import { RestorePrefs } from './parts.tsx';

// --- The text above --------------------------------------------------------------------

/** Something to look at in the language it is written in here, each paragraph by its sentences. */
const SAMPLES: Record<'zh' | 'ja' | 'en', { title: string; text: string[][] }> = {
  zh: {
    title: '下雨之前',
    text: [
      ['整条街会安静大约 10 分钟。', '卖伞的人最先知道，他把招牌收进来，再把写着 Umbrellas 的架子往外推一点。'],
      ['我在屋檐下数过三次：第一次停下来的是猫，第二次是送外卖的，第三次才是风。'],
      ['然后第一滴落在铁皮上，声音像有人在楼上放下一枚硬币。', '所有人都抬头看了一眼，又装作没有看。', '等到第二枚、第三枚跟着落下来，街上的伞才一把一把撑开。'],
    ],
  },
  ja: {
    title: '雨が降る前に',
    text: [
      ['通りは10分ほど静かになります。', '最初に気づくのは傘売りです。看板をしまい、傘の棚を少しだけ外へ押し出します。'],
      ['軒下で三度数えてみました。まず猫が足を止め、次に配達の人、風は最後でした。'],
      ['やがて最初の一滴がトタン屋根に落ち、二階で誰かが硬貨を置いたような音がします。', '誰もが空を見上げ、見なかったふりをします。', '二滴、三滴と続くころ、傘がひとつ、またひとつと開いていきます。'],
    ],
  },
  en: {
    title: 'Before the rain',
    text: [
      ['The street goes quiet for about ten minutes.', 'The man who sells umbrellas knows first: he takes his sign in, and pushes the rack a little further out.'],
      ['I have counted from under the eaves three times. The cat stops first, then the couriers, and the wind comes last.'],
      ['Then a drop lands on the tin roof, like somebody upstairs putting down a coin.', 'Everybody looks up, and pretends they did not.', 'By the second and the third the umbrellas are opening, one after another.'],
    ],
  },
};

function Sample({ focus }: { focus: Prefs['focus'] }) {
  const [main = ''] = useSettings().languages;
  const known = main.startsWith('zh') ? 'zh' : main.startsWith('ja') ? 'ja' : 'en';
  const { title, text } = SAMPLES[known];
  const on = focus === 'off' || focus === 'typewriter' ? undefined : '';
  return (
    <div className="show-text" lang={known === 'en' ? 'en' : main} aria-hidden="true">
      <div className="column">
        <p className="title">{title}</p>
        <div className="prose" data-now={on}>
          {text.map((sentences, index) => (
            <p key={index} className={focus === 'paragraph' && index === 0 ? 'now' : undefined}>
              {sentences.map((sentence, at) => <span key={at} className={focus === 'sentence' && index + at === 0 ? 'now' : undefined}>{sentence}{known === 'en' ? ' ' : ''}</span>)}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}

// --- What a new post begins with ----------------------------------------------------------

const LANGUAGES = [
  'zh', 'zh-Hant', 'en', 'ja', 'ko', 'es', 'fr', 'de', 'pt', 'it', 'nl', 'ru', 'uk', 'pl', 'cs', 'sv', 'da', 'nb', 'fi', 'hu', 'ro', 'el', 'tr',
  'ar', 'he', 'fa', 'hi', 'bn', 'ta', 'th', 'vi', 'id', 'ms', 'tl',
];

function PickLanguage({ without, onPick }: { without: string[]; onPick: (lang: string) => void }) {
  const [query, setQuery] = React.useState('');
  const words = query.trim().toLowerCase();
  const found = LANGUAGES.filter((code) => !without.includes(code) && `${code} ${ownName(code)} ${languageName(code)}`.toLowerCase().includes(words));
  return (
    <Picker
      placeholder={t('Search languages')}
      query={query}
      onQuery={setQuery}
      note={found.length ? null : t('No results')}
      choices={found.map((code) => ({ id: code, label: ownName(code), hint: ownName(code) === languageName(code) ? undefined : languageName(code) }))}
      onPick={onPick}
    />
  );
}

/** These are the library's, and the same for everybody who writes in it. */
function Languages() {
  const { sync } = useWorld();
  const { languages, translate } = useSettings();
  const [main, ...others] = languages as [string, ...string[]];
  return (
    <>
      <Row name={t('Language')} icon="tongue">
        <Pop label={t('Language')} className="hang-picker" placement="bottom-end" button={(props) => <Button kind="plain" {...props}>{ownName(main)}<Icon name="down" small /></Button>}>
          {(close) => <PickLanguage without={[main]} onPick={(code) => { sync.set({ languages: [code, ...others.filter((other) => other !== code)] }); close(); }} />}
        </Pop>
      </Row>
      <Row name={t('Translations')} icon="swap">
        <span className="chips">
          {others.map((code) => (
            <button key={code} type="button" className="chip" data-tip={t('Remove {name}', { name: languageName(code) })} onClick={() => sync.set({ languages: languages.filter((other) => other !== code) })}>{ownName(code)}<Icon name="close" small /></button>
          ))}
          <Pop label={t('Add translation')} className="hang-picker" placement="bottom-end" button={(props) => <Button icon="plus" label={t('Add translation')} {...props} />}>
            {(close) => <PickLanguage without={languages} onPick={(code) => { sync.set({ languages: [...languages, code] }); close(); }} />}
          </Pop>
        </span>
      </Row>
      {others.length > 0 && <SwitchRow name={t('Translate new posts')} icon="copy" on={translate} onChange={(on) => sync.set({ translate: on })} />}
    </>
  );
}

/** Whether drafts say how far along they are. Every space has it to itself, so with several it is a list to tick. */
function Status() {
  const world = useWorld();
  const spaces = useSpaces().filter(({ id }) => !isLent(id));
  if (!spaces.length || !allows(world, 'manage', 'all')) return null;
  const set = (id: string, steps: boolean) => world.sync.update('space', id, { steps });
  const name = t('Writing status');
  if (spaces.length === 1) return <SwitchRow name={name} icon="done" on={hasSteps(spaces[0]!)} onChange={(on) => set(spaces[0]!.id, on)} />;
  return (
    <Row name={name} icon="done">
      <ChooseAny named label={name} on={Object.fromEntries(spaces.map((space) => [space.id, hasSteps(space)]))} options={spaces.map((space) => [space.id, spaceName(space), <SpaceIcon key={space.id} space={space} />] as const)} onChange={set} />
    </Row>
  );
}

function NewPosts() {
  const world = useWorld();
  const { authors } = useSettings();
  const { author } = usePrefs();
  const manages = allows(world, 'manage', 'all');
  if (!manages && !authors.length) return null;
  const mine = authors.find(({ id }) => id === author) ?? authors[0];
  return (
    <Group name={t('New post')}>
      {manages && <Languages />}
      {mine && <Row name={t('Author')} icon="user"><Choose label={t('Author')} value={mine.id} options={authors.map(({ id, name }) => [id, name || t('Untitled')])} onChange={(id) => prefer({ author: id })} /></Row>}
    </Group>
  );
}

// --- Without a network ----------------------------------------------------------------------

const inMegabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1e6)).toLocaleString()} MB`;

/** For this device alone, so no other one is told, nor an agent. */
function OfflineMode() {
  const { on, state, done, of, bytes, lost } = useOfflineMode();
  if (!canKeep()) return <Group name={t('This device')}><Row name={t('Offline mode')} icon="cloud-off"><span className="set-aside">{t('Needs HTTPS')}</span></Row></Group>;
  const words = { keeping: t('Downloading'), ready: t('Ready to use offline'), waits: t('Continues once connected'), full: t('Not enough space') }[state];
  return (
    <Group name={t('This device')}>
      <SwitchRow name={t('Offline mode')} icon="cloud-off" on={on} onChange={setOffline} />
      {on && (
        <div className="set-row" role="status">
          <Icon name={state === 'ready' ? 'check' : state === 'full' ? 'warn' : 'cloud'} />
          <span>{words}</span>
          <div><span className="set-aside">{state === 'ready' ? sentence([...(lost ? [t('{n} picture unavailable|{n} pictures unavailable', { n: lost })] : []), ...(bytes ? [inMegabytes(bytes)] : [])]) : of ? `${done}/${of}` : ''}</span></div>
        </div>
      )}
      {on && clearsSoon() && <Row name={t('Add to the home screen, or Safari may clear it')} icon="phone" />}
    </Group>
  );
}

// --- The page ------------------------------------------------------------------------------

const WIDTHS: [Prefs['width'], string][] = [['narrow', t('Narrow')], ['regular', t('Regular')], ['wide', t('Wide@width')]];
const FOCUS: [Prefs['focus'], string][] = [['off', t('Off')], ['typewriter', t('Typewriter@focus')], ['sentence', t('Sentence')], ['paragraph', t('Paragraph')]];
const SHOWN = [['tools', t('Floating tools'), 'letter'], ['count', t('Word count'), 'hash']] as const;
const TYPED = [['spell', t('Spell check'), 'spell'], ['quotes', t('Smart punctuation'), 'marks']] as const;

const LAID = ['size', 'leading', 'width', 'indent', 'spaced'] as const;
/** A phone has a text size of its own. */
const lay = ({ size, ...rest }: Partial<Prefs>) => { if (size !== undefined) setTextSize(size); prefer(rest); };

export function Write() {
  const prefs = usePrefs();
  const settings = useSettings();
  const font: Font = prefs.font ?? settings.font;
  // Each face says its own name.
  React.useEffect(() => { for (const [id] of FONT_NAMES) void loadFace(id).catch(() => undefined); }, []);
  return (
    <>
      <Sample focus={prefs.focus} />
      <Pics label={t('Writing font')} inRow={4} tall={70}>
        {FONT_NAMES.map(([id, name]) => <Pic key={id} name={name} on={font === id} onPick={() => prefer({ font: id })}><b className="pic-face" data-id={id}>{t('Aa')}</b></Pic>)}
      </Pics>
      <Group name={t('Typesetting')} tail={<RestorePrefs of={LAID} now={{ ...prefs, size: textSize(prefs, KIND) }} set={lay} />}>
        <Row name={t('Font size')} icon="text"><Slide label={t('Font size')} value={textSize(prefs, KIND)} {...SIZES} onChange={setTextSize} /></Row>
        <Row name={t('Line height')} icon="leading"><Slide label={t('Line height')} value={prefs.leading} {...LEADINGS} onChange={(leading) => prefer({ leading })} /></Row>
        <Row name={t('Line width')} icon="measure"><Tabs label={t('Line width')} value={prefs.width} options={WIDTHS} onChange={(width) => prefer({ width })} /></Row>
        <SwitchRow name={t('First-line indent')} icon="indent" on={prefs.indent} onChange={(indent) => prefer({ indent })} />
        <SwitchRow name={t('Chinese–Latin spacing')} icon="between" on={prefs.spaced} onChange={(spaced) => prefer({ spaced })} />
      </Group>
      <Group name={t('Editing')}>
        <Row name={t('Focus mode')} icon="focus"><Choose label={t('Focus mode')} value={prefs.focus} options={FOCUS} onChange={(focus) => prefer({ focus })} /></Row>
        <Row name={t('Show@list')} icon="eye"><ChooseAny label={t('Show@list')} on={prefs} options={SHOWN} onChange={(id, on) => prefer({ [id]: on })} /></Row>
        <Row name={t('Typing aids')} icon="keyboard"><ChooseAny label={t('Typing aids')} on={prefs} options={TYPED} onChange={(id, on) => prefer({ [id]: on })} /></Row>
        <Status />
      </Group>
      <NewPosts />
      <OfflineMode />
    </>
  );
}
