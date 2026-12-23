// How Inkstone looks to whoever is here. Light or dark, how large and in what
// language is a matter of this screen; the rest is theirs on every one.

import * as React from 'react';

import { bodyId, type Post } from '#core/shared/model.ts';
import type { Prefs } from '#core/shared/prefs.ts';
import { chosenTongue, chooseTongue, t, TONGUES, type Tongue } from '#core/shared/words.ts';
import { leftOut } from '../aside.ts';
import { useGlimpses, usePosts, useSettings, useTags, useWorld } from '../library.tsx';
import { Icon } from '#ui/icons.tsx';
import { Choose, Group, SetRow as Row, Tabs } from '../parts.tsx';
import { Entry, howListed } from '../Posts.tsx';
import { prefer, usePrefs } from '../prefs.ts';
import { told } from '../screen.ts';
import { setScale, setTheme, useScale, useTheme, type Scale, type Theme } from '../theme.ts';
import { Colour } from '#ui/Colour.tsx';
import { Button, Menu, NARROW, Pop, useMedia } from '../ui/ui.tsx';
import { Pic, Pics, SwitchRow } from './parts.tsx';

const ACCENTS: [string, string][] = [['', t('Ink')], ['#4c62b8', t('Indigo')], ['#3f7d5e', t('Pine')], ['#a65a2e', t('Ochre')], ['#a3456b', t('Plum')]];

export function Accents({ label, value, onChange }: { label: string; value: string; onChange: (colour: string) => void }) {
  const own = value !== '' && !ACCENTS.some(([colour]) => colour === value);
  return (
    <div className="swatches" role="group" aria-label={label}>
      {ACCENTS.map(([colour, name]) => (
        <button key={name} type="button" className="swatch" title={name} aria-label={name} aria-pressed={value === colour} style={colour ? { background: colour } : undefined} onClick={() => onChange(colour)} />
      ))}
      <Pop label={t('Custom')} placement="bottom-end" button={(props) => <button type="button" className="swatch swatch-own" title={t('Custom')} aria-label={t('Custom')} data-on={own || undefined} style={own ? { background: value } : undefined} {...props} />}>
        {() => <Colour value={value || '#4c62b8'} onChange={onChange} />}
      </Pop>
    </div>
  );
}

/** The app in small, in one of its two lights. */
const Small = ({ light }: { light: 'light' | 'dark' }) => (
  <span className="pic-app" data-in={light}><b><i /><i style={{ width: '70%' }} /><i style={{ width: '84%' }} /></b><b><i /><i /><i style={{ width: '82%' }} /></b></span>
);
const THEMES: [Theme, string, ('light' | 'dark')[]][] = [['system', t('System'), ['light', 'dark']], ['light', t('Light'), ['light']], ['dark', t('Dark'), ['dark']]];
const SCALES: [Scale, string][] = [['small', t('Small')], ['regular', t('Regular')], ['large', t('Large')]];
const OPENS: [Prefs['opens'], string][] = [['last', t('Where I left off')], ['all', t('All posts')], ['waiting', t('For you')], ['new', t('New post')]];

const LISTS: [Prefs['list'], string][] = [['full', t('Full')], ['compact', t('Compact')], ['titles', t('Titles only')]];

/** The latest post as the list has it: one with a picture and all, if there is any. */
function Listed({ prefs }: { prefs: Prefs }) {
  const posts = usePosts();
  const tags = useTags();
  const glimpses = useGlimpses();
  const glimpse = (post: Post) => glimpses[bodyId(post, post.lang)];
  const names = React.useMemo(() => new Map(tags.map((tag) => [tag.id, tag.name])), [tags]);
  const narrow = useMedia(NARROW);
  const much = (post: Post) => Number(Boolean(post.shareImage || glimpse(post)?.picture)) * 2 + Number(post.tags.length > 0) + Number(Boolean(post.excerpt || glimpse(post)?.opening));
  const [post] = posts.filter(({ archivedAt }) => !archivedAt).toSorted((a, b) => much(b) - much(a) || b.updatedAt.localeCompare(a.updatedAt));
  if (!post) return null;
  return <div className="show-list" inert><ul className="entries" {...howListed(prefs)}><Entry post={post} tags={names} glimpse={glimpse(post)} steps={false} needs={[]} narrow={narrow} /></ul></div>;
}

/** Rows go from the sidebar by a right click there. Only while some are gone is there anything to say here. */
function Side() {
  const world = useWorld();
  usePrefs();
  const out = leftOut(world);
  if (!out.length) return null;
  return (
    <Row name={t('Hidden in sidebar')} icon="sidebar">
      <Pop label={t('Hidden in sidebar')} placement="bottom-end" button={(props) => <Button kind="plain" {...props}>{t('Show hidden')}<Icon name="down" size={12} /></Button>}>
        {(close) => <Menu onDone={close} items={out} />}
      </Pop>
    </Row>
  );
}

export function Look() {
  const theme = useTheme();
  const scale = useScale();
  const prefs = usePrefs();
  const { accent } = useSettings();
  return (
    <>
      <Pics label={t('Theme')} inRow={3}>
        {THEMES.map(([id, name, lights]) => <Pic key={id} name={name} on={theme === id} onPick={() => setTheme(id)}>{lights.map((light) => <Small key={light} light={light} />)}</Pic>)}
      </Pics>
      <Group>
        <Row name={t('Accent')} icon="brush"><Accents label={t('Accent')} value={prefs.accent ?? accent} onChange={(colour) => prefer({ accent: colour })} /></Row>
        <Row name={t('Interface size')} icon="text"><Tabs label={t('Interface size')} value={scale} options={SCALES} onChange={setScale} /></Row>
        <Row name={t('Interface language')} icon="tongue">
          <Choose<Tongue | 'system'> label={t('Interface language')} value={chosenTongue() ?? 'system'} options={[['system', t('System')], ...TONGUES]} onChange={(next) => { told('tongue', next); chooseTongue(next === 'system' ? null : next); }} />
        </Row>
        <Row name={t('Open at start')} icon="home"><Choose label={t('Open at start')} value={prefs.opens} options={OPENS} onChange={(opens) => prefer({ opens })} /></Row>
        <Side />
        <SwitchRow name={t('Help buttons')} icon="help" on={prefs.asks} onChange={(asks) => prefer({ asks })} />
      </Group>
      <Group name={t('Post list')}>
        <Listed prefs={prefs} />
        <Row name={t('Show@list')} icon="tall"><Tabs label={t('Show@list')} value={prefs.list} options={LISTS} onChange={(list) => prefer({ list })} /></Row>
      </Group>
    </>
  );
}
