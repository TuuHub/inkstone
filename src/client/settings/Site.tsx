// The sites posts go out to, one at a time: what each is called, where on it a
// post is, and how it hears that something changed. The first is there from the
// start, and has what all of them share.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { CARDS } from '#core/shared/blocks/draw.ts';
import { CARD_PARTS, CARD_SERVICE, CARD_THEMES, cardOption, hasThemes, PIXEL_FONTS, readCard, takesCover, withCardOption, type CardOption } from '#core/shared/card.ts';
import { isDated, isZone, MAIN, type SettingsFields, type Space } from '#core/shared/model.ts';
import { placesOf } from '#core/shared/says.ts';
import { t } from '#core/shared/words.ts';
import { ask, askAgain, useAskAgain } from '../answers.ts';
import { api, Refused, type SiteLinks } from '../api.ts';
import { CardLooks, CardPicks } from '../Card.tsx';
import { useHost } from '../editor/host.ts';
import { SiteFields } from '../Fields.tsx';
import { Icon, type IconName } from '#ui/icons.tsx';
import { homeUrl, siteName, useSettings, useWorld } from '../library.tsx';
import { isInk } from '../look.ts';
import { Logo } from '../Marks.tsx';
import { Notices } from '../Notices.tsx';
import { OutletRow } from '../Outlet.tsx';
import { Choose, Group, Line, NoAnswer, SetRow as Row } from '../parts.tsx';
import { go, Link, to } from '../route.ts';
import { patternOf, readFeed } from '#import/feed.ts';
import { nameTrouble, spaceName, useSpaces } from '../spaces.tsx';
import { isPicture, keepPicture, PICTURES, whyNotSent } from '../sync/files.ts';
import { sure } from '#ui/Over.tsx';
import { Button, Menu, Pop, say, Switch, SwitchRow, Unfold } from '../ui/ui.tsx';
import { remove } from '../undo.ts';
import { tellUnlike, useUnlike } from '../unlike.ts';
import { AddSite, saidWrong, SiteKey } from './AddSite.tsx';
import { Authors } from './Authors.tsx';
import { Accents } from './Look.tsx';
import { failed, zoneHere } from './parts.tsx';

/** Where one is added has an address like the others. No space goes by this name. */
const NEW = 'new';

/** What every address begins with need not be read each time. */
const shortly = (address: string) => address.replace(/^https:\/\//u, '');
const isAddress = (text: string) => /^https?:\/\//iu.test(text) && URL.canParse(text);

/** An address with gaps in it. The ones that can only be at its end need not be typed. */
const pattern = (last: string, needs?: string) => (text: string): { good: string } | { bad: string } => {
  if (!text) return { good: '' };
  let url = /^https?:\/\//iu.test(text) ? text : `https://${text}`;
  if (!URL.canParse(url.replaceAll(/[{}]/gu, ''))) return { bad: t('Invalid address') };
  if (needs && !url.includes(needs)) return { bad: t('Mark the language with {mark}', { mark: needs }) };
  if (!url.includes(last)) url = `${url.replace(/\/$/u, '')}/${last}`;
  return { good: url };
};

/** Where posts are, or only where the site is: that is looked at then. */
const placeOrSite = (text: string): { good: string } | { bad: string } => {
  const read = pattern('{slug}')(text);
  return 'good' in read && text && !/[{}]/u.test(text) ? { good: read.good.replace(/\{slug\}$/u, '') } : read;
};

/** An OGIS, or any service whose address says where the title goes. */
const service = (text: string): { good: string } | { bad: string } => {
  const good = readCard(text);
  return good !== null ? { good } : { bad: /\{\w+\}/u.test(text) && !text.includes('{title}') ? t('Mark the title with {mark}', { mark: '{title}' }) : t('Invalid address') };
};

// --- What it is called --------------------------------------------------------------

/** A picture chosen here is on every page of the app and in the tab. */
function LogoRow() {
  const { sync } = useWorld();
  const { logo } = useSettings();
  const files = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const take = (file: File | undefined) => {
    if (!file || !isPicture(file)) return;
    setBusy(true);
    Promise.all([keepPicture(file), isInk(file)]).then(([src, logoInk]) => sync.set({ logo: src, logoInk }), (error: unknown) => say(whyNotSent(error), { bad: true })).finally(() => setBusy(false));
  };
  return (
    <Row name={t('Icon')} icon="image">
      <input ref={files} type="file" accept={PICTURES} hidden onChange={(event) => { take(event.target.files?.[0]); event.target.value = ''; }} />
      {logo && <Button onClick={() => sync.set({ logo: '', logoInk: false })}>{t('Remove')}</Button>}
      <Button kind="plain" disabled={busy} onClick={() => files.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); take(event.dataTransfer.files[0]); }}>{t('Change@icon')}</Button>
    </Row>
  );
}

function About({ space, links }: { space: Space; links: SiteLinks | undefined }) {
  const world = useWorld();
  const { sync, library } = world;
  const settings = useSettings();
  const main = space.id === MAIN;
  const name = main ? settings.name : spaceName(space);
  const set = (fields: Partial<Space>) => sync.update('space', space.id, fields);
  const home = homeUrl(library, space);
  return (
    <Group>
      <div className="set-row site-top">
        {main ? <Logo of={settings} size={40} /> : space.icon ? <span className="site-emoji" aria-hidden="true">{space.icon}</span> : <span className="site-letter" aria-hidden="true">{name.charAt(0)}</span>}
        <span className="set-who"><b>{name}</b><small>{new URL(home).host}</small></span>
        <div>
          {links && (links.key || links.hook || links.outlet || links.ghost) && <span className="site-on">{t('Connected@site')}</span>}
          <Button kind="plain" onClick={() => void window.open(home, '_blank', 'noopener')}>{t('Open')}<Icon name="out" /></Button>
        </div>
      </div>
      <Row name={t('Name@site')} icon="text">
        {main
          ? <Line label={t('Name@site')} value={settings.name} check={(text) => (text ? { good: text.slice(0, 80) } : { bad: t('Cannot be empty') })} onSave={(text) => sync.set({ name: text })} />
          : <Line label={t('Name@site')} value={space.name} check={(text) => { const bad = text ? nameTrouble(world, space, text) : t('Cannot be empty'); return bad ? { bad } : { good: text.slice(0, 80) }; }} onSave={(text) => set({ name: text })} />}
      </Row>
      {main ? <LogoRow /> : <Row name={t('Icon')} icon="image"><Line label={t('Icon')} placeholder="Emoji" value={space.icon} check={(text) => (!text || /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(text) ? { good: [...new Intl.Segmenter().segment(text)][0]?.segment ?? '' } : { bad: t('Give one emoji') })} onSave={(icon) => set({ icon })} /></Row>}
      {main && <Row name={t('Colour')} icon="brush"><Accents label={t('Colour')} value={settings.accent} onChange={(accent) => sync.set({ accent })} /></Row>}
    </Group>
  );
}

// --- Where its posts are --------------------------------------------------------------

/** A site that is built anew is told by calling an address of its own. */
function Deploys({ space, links, onLinks }: { space: string; links: SiteLinks | undefined; onLinks: () => void }) {
  const [typing, setTyping] = React.useState(false);
  /** An address the server has, though its answer to who has what is still on its way. */
  const [sent, setSent] = React.useState(false);
  const field = React.useRef<HTMLInputElement>(null);
  /** Turned off again, it forgets what was typed. */
  const wanted = React.useRef(false);
  const on = Boolean(links?.hook);
  if (on && sent) setSent(false);
  // Given to the server from outside, it cannot be taken away in here.
  const fixed = on && !links?.own.hook;
  // Not `autoFocus`: opened again while it was closing, the field is the same one.
  React.useLayoutEffect(() => { if (typing) field.current?.focus(); }, [typing]);
  const save = (hook: string) => {
    setTyping(false);
    setSent(Boolean(hook));
    void api.setHook(space, hook).then(onLinks, (error: unknown) => {
      setSent(false);
      if (error instanceof Refused && error.message === 'inside') say(t('Only the owner can use this address'), { bad: true }); else failed();
    });
  };
  const turn = async () => {
    if (sent) return;
    if (!on) { wanted.current = !typing; setTyping(!typing); }
    else if (await sure(t('Turn off deploys?'), t('Turn off'), t('The address is forgotten'))) save('');
  };
  return (
    <>
      <Row name={t('Deploy after publishing')} icon="loop">
        {on && <span className="set-aside">{links!.hook}</span>}
        {fixed ? <span className="set-aside">{t('Set by the server')}</span> : <Switch keepsCaret label={t('Deploy after publishing')} on={on || typing || sent} onChange={() => void turn()} />}
      </Row>
      <Unfold open={typing && !on}>
        <Row name={t('Deploy hook')} icon="link">
          <Line ref={field} label={t('Deploy hook')} placeholder="https://" value="" check={(text) => (!text || isAddress(text) ? { good: text } : { bad: t('Invalid address') })} onSave={(hook) => { if (wanted.current) save(hook); }} onLeave={() => setTyping(false)} />
        </Row>
      </Unfold>
    </>
  );
}

function Addresses({ space, links, onLinks }: { space: Space; links: SiteLinks | undefined; onLinks: () => void }) {
  const { sync, library } = useWorld();
  const { languages } = useSettings();
  const main = space.id === MAIN;
  const set = (fields: Partial<Space>) => sync.update('space', space.id, fields);
  /** What it comes to while nothing is set here: as the site says, or in Inkstone itself. */
  const here = `${library.origin}/read/~${space.id}/{slug}`;
  const usual = main ? library.site : { post: here, translation: `${here}/{lang}` };
  const { says } = space;
  const { address } = placesOf(space);
  /** There is a copy here only of what is in another place. */
  const elsewhere = !homeUrl(library, space).startsWith(`${library.origin}/read`);
  const asked = useQuery({ ...ask.says(space.id), enabled: Boolean(says) });
  const unlike = useUnlike(space);
  const [looking, setLooking] = React.useState('');
  /** A site knows where its posts are, or its feed shows it. */
  const look = async (site: string) => {
    setLooking(site);
    let found = '';
    try {
      const { says: told, wrong } = await api.hearSite(space.id, site);
      if (told?.address) { set({ address: '' }); return; }
      if (wrong) say(saidWrong(wrong), { bad: true });
      const seen = new URL(site).pathname === '/' ? await api.lookAt(site) : null;
      found = seen?.feed ? patternOf(readFeed(seen.feed, seen.address)) : '';
    } catch { /* Then it is as somebody typed it. */ } finally { setLooking(''); }
    place(found || `${site}{slug}`);
  };
  /** The addresses of what is not a post in the main language. For most sites they follow from that one. */
  const [open, setOpen] = React.useState(false);
  const inside = React.useId();
  const translated = languages.length > 1 || Boolean(space.translation);
  const others = [...(translated ? [t('Translation address')] : []), t('Page address'), t('Draft preview')];
  const own = [space.translation, space.pages, space.draft].filter(Boolean).length;
  const place = (post: string) => set({ address: post, ...(isDated(post) && !space.zone ? { zone: zoneHere() } : {}) });
  const forget = async () => {
    if (await sure(t('Remove what the site has set?'), t('Remove'))) await api.forgetSite(space.id).catch(failed);
  };
  return (
    <Group name={t('Posts@site')}>
      <Row name={t('Post address')} icon="link">
        {looking && <span className="spinner" />}
        <Line label={t('Post address')} placeholder={shortly(says?.address ?? usual.post)} value={shortly(looking || space.address)} check={placeOrSite} onSave={(next) => { if (!next || next.includes('{')) place(next); else void look(next); }} />
      </Row>
      {isDated(address || usual.post) && <Row name={t('Time zone')} icon="clock"><Line label={t('Time zone')} placeholder={says?.zone ?? 'UTC'} value={space.zone ?? ''} check={(zone) => (!zone || isZone(zone) ? { good: zone } : { bad: t('Not a time zone') })} onSave={(zone) => set({ zone })} /></Row>}
      {elsewhere && <SwitchRow name={t('Also public on Inkstone')} icon="globe" on={space.reader !== false} onChange={(reader) => set({ reader })} />}
      <SwitchRow name={t('Markdown for agents')} icon="bot" on={space.markdown !== false} onChange={(markdown) => set({ markdown })} />
      <button type="button" className="set-row" aria-expanded={open} aria-controls={inside} data-holds={others.join('\n')} onClick={() => setOpen(!open)}>
        <Icon name="more" /><span>{t('Other addresses')}</span>{own > 0 && <span className="set-aside">{t('{n} set', { n: own })}</span>}<Icon name="down" small />
      </button>
      <Unfold open={open}>
        <div id={inside} className="set-fold">
          {translated && (
            <Row name={t('Translation address')} icon="tongue"><Line label={t('Translation address')} placeholder={shortly(space.address || says?.translation || address || usual.translation)} value={shortly(space.translation)} check={pattern('{slug}', '{lang}')} onSave={(translation) => set({ translation })} /></Row>
          )}
          <Row name={t('Page address')} icon="file"><Line label={t('Page address')} placeholder={shortly(says?.pages ?? (address || usual.post))} value={shortly(space.pages ?? '')} check={pattern('{slug}')} onSave={(pages) => set({ pages })} /></Row>
          <Row name={t('Draft preview')} icon="eye"><Line label={t('Draft preview')} placeholder={shortly(says?.draft ?? ((main && library.draft) || `${library.origin}/draft/{key}/{lang}`))} value={shortly(space.draft)} check={pattern('{key}')} onSave={(draft) => set({ draft })} /></Row>
        </div>
      </Unfold>
      {unlike && <p className="set-note set-none">{t('Could not read the posts at {host}, so the preview has the built-in look', { host: new URL(unlike).host })}<Button kind="plain" onClick={tellUnlike}>{t('What to do')}</Button></p>}
      {says && (
        <Row name={t('Set by the site')} icon="globe">
          <span className="set-aside">{shortly(says.at)}</span>
          <Button icon="trash" label={t('Remove {name}', { name: t('Set by the site') })} onClick={() => void forget()} />
        </Row>
      )}
      {says && asked.data?.wrong && <p className="set-note set-wrong">{saidWrong(asked.data.wrong)}</p>}
      <Deploys space={space.id} links={links} onLinks={onLinks} />
    </Group>
  );
}

// --- The picture a shared link shows -----------------------------------------------------

const PARTS: Record<(typeof CARD_PARTS)[number], [string, IconName]> = {
  excerpt: [t('Excerpt'), 'text'], author: [t('Author'), 'user'], avatar: [t('Avatar'), 'image'], tag: [t('Tags'), 'tag'], date: [t('Date'), 'calendar'], icon: [t('Icon'), 'spark'],
};

/** What an OGIS puts on it. It all stands in the address, where the service finds it too. */
function OnIt({ space, onCard }: { space: Space; onCard: (card: string) => void }) {
  const world = useWorld();
  const { accent } = useSettings();
  const [open, setOpen] = React.useState(false);
  const inside = React.useId();
  const has = (name: CardOption) => cardOption(space.card, name);
  const put = (name: CardOption, value: string | null) => onCard(withCardOption(space.card, name, value));
  const own = [...CARD_PARTS, 'site', 'accent', 'pixelFont'] as const;
  const n = own.filter((name) => has(name) !== null).length;
  return (
    <>
      <button type="button" className="set-row" aria-expanded={open} aria-controls={inside} onClick={() => setOpen(!open)}>
        <Icon name="more" /><span>{t('On the image')}</span>{n > 0 && <span className="set-aside">{t('{n} set', { n })}</span>}<Icon name="down" small />
      </button>
      <Unfold open={open}>
        <div id={inside} className="set-fold">
          <Row name={t('Site name')} icon="globe"><Line label={t('Site name')} placeholder={siteName(world, space.id)} value={has('site') ?? ''} onSave={(name) => put('site', name || null)} /></Row>
          {CARD_PARTS.map((part) => <SwitchRow key={part} name={PARTS[part][0]} icon={PARTS[part][1]} on={has(part) !== ''} onChange={(on) => put(part, on ? null : '')} />)}
          <Row name={t('Colour')} icon="brush"><Accents label={t('Colour')} value={has('accent') ?? accent} onChange={(value) => put('accent', value === accent ? null : value)} /></Row>
          {(space.cardTheme || CARD_THEMES[0]![0]) === 'pixel' && (
            <Row name={t('Font')} icon="text"><Choose label={t('Font')} value={has('pixelFont') ?? ''} options={[['', t('Default')], ...PIXEL_FONTS]} onChange={(font) => put('pixelFont', font || null)} /></Row>
          )}
        </div>
      </Unfold>
    </>
  );
}

function Shared({ space }: { space: Space }) {
  const { sync } = useWorld();
  const [all, setAll] = React.useState(false);
  const set = (fields: Partial<Space>) => sync.update('space', space.id, fields);
  const on = Boolean(space.card);
  const looks = hasThemes(space);
  return (
    <Group
      name={t('Share images')}
      bare
      tail={<div className="set-tail"><Switch label={t('Share images')} on={on} onChange={(next) => set({ card: next ? CARD_SERVICE : '' })} /></div>}
    >
      <Unfold open={on} className="set-under">
        <div>
          {looks && <CardPicks space={space} onPick={(cardTheme) => set({ cardTheme })} onAll={() => setAll(true)} />}
          {/* One that draws in a way of its own has nothing to choose from here. */}
          {(!looks || takesCover(space)) && (
            <div className="set-box">
              {!looks && <Row name={t('Drawn by')} icon="globe"><Line label={t('Drawn by')} value={space.card ?? ''} check={service} onSave={(card) => set({ card })} /></Row>}
              {takesCover(space) && <SwitchRow name={t('Title on cover')} icon="image" on={Boolean(space.cardOver)} onChange={(cardOver) => set({ cardOver })} />}
              {looks && <OnIt space={space} onCard={(card) => set({ card })} />}
            </div>
          )}
        </div>
      </Unfold>
      {all && (
        <CardLooks space={space} onPick={(cardTheme) => set({ cardTheme })} onClose={() => setAll(false)}>
          <label className="looks-by"><span>{t('Drawn by')}</span><Line label={t('Drawn by')} value={space.card ?? ''} check={service} onSave={(card) => set({ card })} /></label>
        </CardLooks>
      )}
    </Group>
  );
}

// --- What readers find there ------------------------------------------------------------------

const EXTRAS: [keyof Pick<SettingsFields, 'music' | 'credits' | 'comments'>, string, IconName][] = [['comments', t('Comments'), 'comment'], ['music', 'Apple Music', 'music'], ['credits', t('AI credits'), 'bot']];

function Extras() {
  const { sync } = useWorld();
  const settings = useSettings();
  return <Group name={t('Features')}>{EXTRAS.map(([key, name, icon]) => <SwitchRow key={key} name={name} icon={icon} on={settings[key]} onChange={(on) => sync.set({ [key]: on })} />)}</Group>;
}

// --- How it is tied to here ----------------------------------------------------------------------

/** Blocks this site has a look of its own for: it is given them as they were written. */
function Draws({ space, onChange }: { space: Space; onChange: (draws: string[]) => void }) {
  const { blocks: { all, code, grammar }, named } = useHost();
  const { draws } = space;
  const fixed = [...new Set([...space.says?.draws ?? [], ...(space.id === MAIN ? [...named].filter((name) => !grammar[name]?.moves) : [])])];
  const nameOf = (name: string) => (name === CARDS ? t('Galleries and cards') : all.get(name)?.label || grammar[name]?.label || code[name]?.label || name);
  const others = [...all.keys(), CARDS].filter((name) => !fixed.includes(name));
  return (
    <span className="chips">
      {fixed.map((name) => <span key={name} className="chip">{nameOf(name)}</span>)}
      {draws.filter((name) => !fixed.includes(name)).map((name) => (
        <button key={name} type="button" className="chip" data-tip={t('Remove {name}', { name: nameOf(name) })} onClick={() => onChange(draws.filter((other) => other !== name))}>{nameOf(name)}<Icon name="close" small /></button>
      ))}
      <Pop label={t('Drawn by the site')} placement="bottom-end" button={(props) => <Button icon="plus" label={t('Add')} {...props} />}>
        {(close) => <Menu many onDone={close} items={others.map((name) => ({ id: name, label: nameOf(name), checked: draws.includes(name), run: () => onChange(draws.includes(name) ? draws.filter((other) => other !== name) : [...draws, name]) }))} />}
      </Pop>
    </span>
  );
}

function Ties({ space, links, onLinks }: { space: Space; links: SiteLinks; onLinks: () => void }) {
  const { sync } = useWorld();
  const [made, setMade] = React.useState<{ key: string; instead: boolean } | null>(null);
  const drop = async () => {
    if (!await sure(t('Remove the access key?'), t('Remove'), t('The site can no longer read its posts here'))) return;
    await api.dropSiteKey(space.id).then(() => { setMade(null); onLinks(); }, failed);
  };
  const make = () => void api.newSiteKey(space.id).then((key) => { setMade({ key, instead: links.key }); onLinks(); }, failed);
  return (
    <Group name={t('Connection')}>
      <OutletRow space={space.id} links={links} onLinks={onLinks} />
      <Row name={t('Access key@site')} icon="key">
        {links.key && !made && <span className="set-aside">{t('Set')}</span>}
        {links.own.key && <Button icon="trash" label={t('Remove {name}', { name: t('Access key@site') })} onClick={() => void drop()} />}
        <Button kind="plain" onClick={make}>{links.key ? t('Replace') : t('Create')}</Button>
      </Row>
      <Unfold open={made !== null}>{made && <SiteKey siteKey={made.key} instead={made.instead} onDone={() => setMade(null)} />}</Unfold>
      <Row name={t('Drawn by the site')} icon="block"><Draws space={space} onChange={(draws) => sync.update('space', space.id, { draws })} /></Row>
    </Group>
  );
}

// --- The page ------------------------------------------------------------------------------------------

function One({ space, links }: { space: Space; links: SiteLinks | undefined }) {
  const { sync } = useWorld();
  const main = space.id === MAIN;
  const onLinks = () => askAgain(ask.sites);
  const leave = async () => {
    const holds = () => { const some = sync.posts.some((post) => post.space === space.id); if (some) say(t('Move or delete its posts first'), { bad: true }); return some; };
    // Asked again, for one can have come in meanwhile.
    if (holds() || !await sure(t('Remove {name}?', { name: spaceName(space) }), t('Remove')) || holds()) return;
    go(to.settings('site'));
    remove(sync, 'space', space.id, { said: t('Removed'), back: () => go(to.settings('site', space.id)) });
  };
  return (
    <>
      <About space={space} links={links} />
      <Addresses space={space} links={links} onLinks={onLinks} />
      <Shared space={space} />
      <SiteFields space={space} />
      {main && <Extras />}
      {main && <Authors />}
      {links && <Ties space={space} links={links} onLinks={onLinks} />}
      {links && <Notices space={space} listeners={links.notices} onLinks={onLinks} />}
      {!main && <div className="set-end"><Button className="set-off" onClick={() => void leave()}>{t('Remove site')}</Button></div>}
    </>
  );
}

export function Site({ item }: { item?: string }) {
  const settings = useSettings();
  const sites = useSpaces().filter(({ kind }) => kind === 'site');
  const links = useQuery(ask.sites);
  // The server has to have heard of a new one before it can tell.
  useAskAgain(ask.sites, sites.length, 400);
  const space = item === NEW ? null : sites.find(({ id }) => id === item) ?? sites[0];
  const row = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { row.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [space?.id, sites.length]);
  return (
    <>
      <nav className="sites" aria-label={t('Sites')}>
        <div ref={row}>{sites.map((site) => <Link key={site.id} to={to.settings('site', site.id === MAIN ? undefined : site.id)} aria-current={site === space ? 'page' : undefined}>{site.id === MAIN ? settings.name : spaceName(site)}</Link>)}</div>
        <Link to={to.settings('site', NEW)} aria-label={t('Add site')} data-tip={t('Add site')} aria-current={space ? undefined : 'page'}><Icon name="plus" /></Link>
      </nav>
      <NoAnswer to={links} />
      {space ? <One key={space.id} space={space} links={links.data?.find((link) => link.space === space.id)} /> : <AddSite />}
    </>
  );
}
