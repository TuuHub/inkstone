// The sites posts go out to: where on each of them a post is, and how it is
// told that something changed. The first is there from the start.

import * as React from 'react';

import { CARDS } from '../shared/blocks/cards.ts';
import { hasThemes, readCard } from '../shared/card.ts';
import { MAIN, type Space } from '../shared/model.ts';
import { t } from '../shared/words.ts';
import { api, type SiteLinks } from './api.ts';
import { CardLook } from './Card.tsx';
import { useHost } from './editor/host.ts';
import { Icon } from './icons.tsx';
import { useSettings, useWorld } from './library.tsx';
import { Copied, Group, Line, SetRow as Row } from './parts.tsx';
import { nameTrouble, openSpace, spaceName, useSpaces } from './spaces.tsx';
import { OutletRow } from './Outlet.tsx';
import { Button, Menu, Pop, say } from './ui/ui.tsx';

const showWhole = (element: HTMLElement | null) => element?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
const failed = () => say(t('That did not work, try again'), { bad: true });

/** An address with gaps in it. The ones that can only be at its end need not be typed. */
const pattern = (last: string, needs?: string) => (text: string): { good: string } | { bad: string } => {
  if (!text) return { good: '' };
  let url = /^https?:\/\//iu.test(text) ? text : `https://${text}`;
  if (!URL.canParse(url.replaceAll(/[{}]/gu, ''))) return { bad: t('Not an address') };
  if (needs && !url.includes(needs)) return { bad: t('Say where the language goes, with {mark}', { mark: needs }) };
  if (!url.includes(last)) url = `${url.replace(/\/$/u, '')}/${last}`;
  return { good: url };
};

/** An OGIS, or any service whose address says where the title goes. */
const card = (text: string): { good: string } | { bad: string } => {
  const good = readCard(text);
  return good !== null ? { good } : { bad: /\{\w+\}/u.test(text) && !text.includes('{title}') ? t('Say where the title goes, with {mark}', { mark: '{title}' }) : t('Not an address') };
};

/** Blocks this site has a look of its own for: it is given them as they were written. */
function Draws({ space, onChange }: { space: Space; onChange: (draws: string[]) => void }) {
  const { blocks: { all, code, grammar }, named } = useHost();
  const { draws } = space;
  const fixed = space.id === MAIN ? [...named].filter((name) => !grammar[name]?.moves) : [];
  const nameOf = (name: string) => (name === CARDS ? t('Galleries and cards') : all.get(name)?.label || grammar[name]?.label || code[name]?.label || name);
  const others = [...all.keys(), CARDS].filter((name) => !fixed.includes(name));
  return (
    <span className="chips">
      {fixed.map((name) => <span key={name} className="chip">{nameOf(name)}</span>)}
      {draws.filter((name) => !fixed.includes(name)).map((name) => (
        <button key={name} type="button" className="chip" title={t('Remove {name}', { name: nameOf(name) })} onClick={() => onChange(draws.filter((other) => other !== name))}>{nameOf(name)}<Icon name="close" size={10} /></button>
      ))}
      <Pop label={t('Drawn by the site')} placement="bottom-end" button={(props) => <Button icon="plus" label={t('Add')} {...props} />}>
        {(close) => <Menu many onDone={close} items={others.map((name) => ({ id: name, label: nameOf(name), checked: draws.includes(name), run: () => onChange(draws.includes(name) ? draws.filter((other) => other !== name) : [...draws, name]) }))} />}
      </Pop>
    </span>
  );
}

function Site({ space, named, links, onLinks }: { space: Space; named: boolean; links: SiteLinks | undefined; onLinks: () => void }) {
  const world = useWorld();
  const { sync, library } = world;
  const settings = useSettings();
  const [editing, setEditing] = React.useState(false);
  const [key, setKey] = React.useState<string | null>(null);
  const [replaced, setReplaced] = React.useState(false);
  const main = space.id === MAIN;
  const set = (fields: Partial<Space>) => sync.update('space', space.id, fields);
  /** What it comes to while nothing is said here. */
  const here = `${library.origin}/read/~${space.id}/{slug}`;
  const usual = main ? library.site : { post: here, translation: `${here}/{lang}` };
  const newKey = async () => {
    setReplaced(Boolean(links?.key));
    await api.newSiteKey(space.id).then((made) => { setKey(made); onLinks(); }, failed);
  };
  return (
    <Group name={named ? main ? settings.name : spaceName(space) : undefined}>
      {!main && <Row name={t('Name@site')}><Line label={t('Name@site')} value={space.name} check={(name) => { const bad = name ? nameTrouble(world, space, name) : t('Cannot be empty'); return bad ? { bad } : { good: name.slice(0, 80) }; }} onSave={(name) => set({ name })} /></Row>}
      <Row name={t('Post address')}><Line label={t('Post address')} placeholder={usual.post} value={space.address} check={pattern('{slug}')} onSave={(address) => set({ address })} /></Row>
      {(settings.languages.length > 1 || space.translation) && (
        <Row name={t('Translation address')}><Line label={t('Translation address')} placeholder={space.address || usual.translation} value={space.translation} check={pattern('{slug}', '{lang}')} onSave={(translation) => set({ translation })} /></Row>
      )}
      <Row name={t('Draft page')}><Line label={t('Draft page')} placeholder={(main && library.draft) || `${library.origin}/draft/{key}/{lang}`} value={space.draft} check={pattern('{key}')} onSave={(draft) => set({ draft })} /></Row>
      <Row name={t('Share images')}><Line label={t('Share images')} placeholder={t('Off@card')} value={space.card ?? ''} check={card} onSave={(address) => set({ card: address })} /></Row>
      {hasThemes(space) && <Row name={t('Share image look')}><CardLook space={space} onPick={(cardTheme) => set({ cardTheme })} /></Row>}
      {links && <OutletRow space={space.id} outlet={links.outlet} onLinks={onLinks} />}
      <Row name={t('Deploy hook')}>
        {links && (links.hook && !editing ? (
          <>
            <span className="set-aside">{links.hook}</span>
            <Button onClick={() => setEditing(true)}>{t('Replace')}</Button>
            {links.own.hook && <Button icon="trash" label={t('Remove {name}', { name: t('Deploy hook') })} onClick={() => void api.setHook(space.id, '').then(onLinks, failed)} />}
          </>
        ) : (
          <Line
            label={t('Deploy hook')}
            placeholder="https://"
            value=""
            autoFocus={editing}
            check={(text) => (!text || (/^https?:\/\//iu.test(text) && URL.canParse(text)) ? { good: text } : { bad: t('Not an address') })}
            onSave={(hook) => void api.setHook(space.id, hook).then(() => { setEditing(false); onLinks(); }, failed)}
            onLeave={() => setEditing(false)}
          />
        ))}
      </Row>
      <Row name={t('Site key')}>
        {links && (
          <>
            {links.key && !key && <span className="set-aside">{t('Set')}</span>}
            <Button kind={links.key ? undefined : 'plain'} onClick={() => void newKey()}>{links.key ? t('Replace') : t('Make one')}</Button>
            {links.own.key && <Button icon="trash" label={t('Remove {name}', { name: t('Site key') })} onClick={() => void api.dropSiteKey(space.id).then(() => { setKey(null); onLinks(); }, failed)} />}
          </>
        )}
      </Row>
      <Row name={t('Drawn by the site')}><Draws space={space} onChange={(draws) => set({ draws })} /></Row>
      {key && (
        <div className="set-key" ref={showWhole}>
          <p>{t('The key is shown only once')}{replaced && <><br />{t('The old one goes on until a day after the site has this one')}</>}</p>
          <Copied name={t('Address@link')} text={library.origin} />
          <Copied name={t('Key')} text={key} />
          <div><Button kind="main" onClick={() => setKey(null)}>{t('Done')}</Button></div>
        </div>
      )}
    </Group>
  );
}

export function Sites() {
  const world = useWorld();
  const spaces = useSpaces();
  const sites = spaces.filter(({ kind }) => kind === 'site');
  const [links, setLinks] = React.useState<SiteLinks[]>([]);
  const load = React.useCallback(() => { void api.sites().then(setLinks, () => undefined); }, []);
  // The server has to have heard of a new one before it can tell.
  React.useEffect(() => { const wait = window.setTimeout(load, links.length ? 400 : 0); return () => window.clearTimeout(wait); }, [load, sites.length]);
  return (
    <div className="set-sites">
      {sites.map((space) => (
        <Site key={space.id} space={space} named={sites.length > 1} links={links.find((link) => link.space === space.id)} onLinks={load} />
      ))}
      <div className="set-more"><Button icon="plus" kind="plain" onClick={() => openSpace(world, 'site')}>{t('Add site')}</Button></div>
    </div>
  );
}
