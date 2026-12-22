import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { MAIN, type Author, type SettingsFields } from '../shared/model.ts';
import { chosenTongue, chooseTongue, listed, t, TONGUES, type Tongue } from '../shared/words.ts';
import { Agents } from './Agents.tsx';
import { ask, askAgain, heard } from './answers.ts';
import { api, Refused, type Person } from './api.ts';
import { Ask } from './Docs.tsx';
import { FacePicker } from './face/FacePicker.tsx';
import { Icon } from './icons.tsx';
import { languageName, ownName, usePosts, useSettings, useWorld } from './library.tsx';
import { FONT_NAMES, isInk, loadFace } from './look.ts';
import { Logo } from './Marks.tsx';
import type { Imported, Shelf } from './outside/import.ts';
import { Area, Face, Group, Head, Line, NoAnswer, SetRow as Row, Tabs } from './parts.tsx';
import { addPasskey } from './passkey.ts';
import { go, Link, to, type Section } from './route.ts';
import { KEYS } from './shortcuts.ts';
import { openShortcuts } from './Shortcuts.tsx';
import { SpaceIcon, spaceName, useSpaces } from './spaces.tsx';
import { scopesFor, SECTION_NAMES } from './settings.ts';
import { Sites } from './Sites.tsx';
import { People } from './People.tsx';
import { StoragePage } from './Storage.tsx';
import { filesWaiting, keepPicture, whyNotSent } from './sync/files.ts';
import { late } from './sync/renew.ts';
import { setTheme, useTheme, type Theme } from './theme.ts';
import { sure } from './ui/Over.tsx';
import { ago, Button, Dialog, Keys, Menu, Picker, Pop, say, Switch } from './ui/ui.tsx';

const LEAST_PASSWORD = 8;
const failed = () => say(t('That did not work, try again'), { bad: true });

// --- The site ----------------------------------------------------------------------

function Site() {
  const { sync } = useWorld();
  const settings = useSettings();
  const { name, logo } = settings;
  const files = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const take = (file: File | undefined) => {
    if (!file?.type.startsWith('image/')) return;
    setBusy(true);
    Promise.all([keepPicture(file), isInk(file)]).then(([src, logoInk]) => sync.set({ logo: src, logoInk }), (error: unknown) => say(whyNotSent(error), { bad: true })).finally(() => setBusy(false));
  };
  return (
    <Group>
      <Row name="Logo">
        {logo && <Button onClick={() => sync.set({ logo: '', logoInk: false })}>{t('Remove')}</Button>}
        <button
          type="button"
          className="set-logo"
          aria-label={t('Change logo')}
          disabled={busy}
          onClick={() => files.current?.click()}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => { event.preventDefault(); take(event.dataTransfer.files[0]); }}
        >
          <Logo of={settings} size={28} />
        </button>
        <input ref={files} type="file" accept="image/*" hidden onChange={(event) => { take(event.target.files?.[0]); event.target.value = ''; }} />
      </Row>
      <Row name={t('Name@site')}>
        <Line label={t('Name@site')} value={name} check={(text) => (text ? { good: text.slice(0, 80) } : { bad: t('Cannot be empty') })} onSave={(text) => sync.set({ name: text })} />
      </Row>
    </Group>
  );
}

// --- Who posts are by ------------------------------------------------------------------

function Writer({ author, first, onChange, menu }: { author: Author; first: boolean; onChange: (set: Partial<Author>) => void; menu: (close: () => void) => React.ReactNode }) {
  const files = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const take = (file: File | undefined) => {
    if (!file?.type.startsWith('image/')) return;
    setBusy(true);
    keepPicture(file).then((avatar) => onChange({ avatar }), (error: unknown) => say(whyNotSent(error), { bad: true })).finally(() => setBusy(false));
  };
  return (
    <li className="writer">
      <button
        type="button"
        className="writer-face"
        aria-label={t('Change picture')}
        disabled={busy}
        onClick={() => files.current?.click()}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => { event.preventDefault(); take(event.dataTransfer.files[0]); }}
      >
        <Face of={author} size={44} />
      </button>
      <input ref={files} type="file" accept="image/*" hidden onChange={(event) => { take(event.target.files?.[0]); event.target.value = ''; }} />
      <div className="writer-text">
        <div className="writer-name">
          <Line label={t('Name')} placeholder={t('Name')} value={author.name} autoFocus={!author.name} onSave={(name) => onChange({ name: name.slice(0, 80) })} />
          {first && <span className="writer-first">{t('Default')}</span>}
          <Pop label={t('More')} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>{menu}</Pop>
        </div>
        <Line
          label={t('Link')}
          placeholder={t('Link')}
          value={author.url}
          check={(text) => {
            const url = text && !/^[a-z]+:/iu.test(text) ? `https://${text}` : text;
            return !url || (/^https?:/iu.test(url) && URL.canParse(url)) ? { good: url } : { bad: t('Not an address') };
          }}
          onSave={(url) => onChange({ url })}
        />
        <Area label={t('About')} placeholder={t('About')} value={author.bio} onChange={(bio) => onChange({ bio: bio.slice(0, 500) })} />
      </div>
    </li>
  );
}

function Authors() {
  const { sync } = useWorld();
  const { authors } = useSettings();
  const posts = usePosts();
  const save = (next: Author[]) => sync.set({ authors: next });
  const add = () => save([...authors, { id: crypto.randomUUID().replaceAll('-', '').slice(0, 16), name: '', url: '', avatar: '', bio: '' }]);
  const remove = async (author: Author) => {
    const by = posts.filter((post) => post.authors?.includes(author.id));
    if (by.length && !await sure(t('Remove {name}?', { name: author.name }), t('Remove'), t('{n} post is by them|{n} posts are by them', { n: by.length }))) return;
    for (const post of by) sync.update('post', post.id, { authors: post.authors.filter((id) => id !== author.id) });
    save(authors.filter(({ id }) => id !== author.id));
  };
  return (
    <Group>
      {authors.length > 0 && (
        <ul className="writers" data-name={t('Authors')}>
          {authors.map((author, index) => (
            <Writer
              key={author.id}
              author={author}
              first={index === 0 && authors.length > 1}
              onChange={(set) => save(authors.map((other) => (other.id === author.id ? { ...other, ...set } : other)))}
              menu={(close) => (
                <Menu
                  onDone={close}
                  items={[
                    ...(index ? [{ id: 'first', label: t('Make default'), icon: 'check' as const, run: () => save([author, ...authors.filter(({ id }) => id !== author.id)]) }] : []),
                    ...(author.avatar ? [{ id: 'bare', label: t('Remove picture'), icon: 'image' as const, run: () => save(authors.map((other) => (other.id === author.id ? { ...other, avatar: '' } : other))) }] : []),
                    { id: 'remove', label: t('Remove'), icon: 'trash', danger: true, apart: Boolean(index || author.avatar), run: () => void remove(author) },
                  ]}
                />
              )}
            />
          ))}
        </ul>
      )}
      <div className="set-add"><Button icon="plus" kind="plain" onClick={add}>{t('Add author')}</Button></div>
    </Group>
  );
}

// --- How it looks --------------------------------------------------------------------

const ACCENTS: [string, string][] = [['', t('Ink')], ['#4c62b8', t('Indigo')], ['#3f7d5e', t('Pine')], ['#a65a2e', t('Ochre')], ['#a3456b', t('Plum')]];

function Accent() {
  const { sync } = useWorld();
  const { accent } = useSettings();
  const own = accent !== '' && !ACCENTS.some(([colour]) => colour === accent);
  return (
    <div className="swatches" role="group" aria-label={t('Accent')}>
      {ACCENTS.map(([colour, name]) => (
        <button key={name} type="button" className="swatch" title={name} aria-label={name} aria-pressed={accent === colour} style={colour ? { background: colour } : undefined} onClick={() => sync.set({ accent: colour })} />
      ))}
      <label className="swatch swatch-own" title={t('Custom')} data-on={own || undefined} style={own ? { background: accent } : undefined}>
        <input type="color" aria-label={t('Custom')} value={accent || '#4c62b8'} onChange={(event) => sync.set({ accent: event.target.value })} />
      </label>
    </div>
  );
}

function Look() {
  const { sync } = useWorld();
  const theme = useTheme();
  const { font } = useSettings();
  // Each face says its own name.
  React.useEffect(() => { for (const [id] of FONT_NAMES) void loadFace(id).catch(() => undefined); }, []);
  return (
    <>
      <Group>
        <Row name={t('Theme')}><Tabs<Theme> label={t('Theme')} value={theme} options={[['system', t('System')], ['light', t('Light')], ['dark', t('Dark')]]} onChange={setTheme} /></Row>
        <Row name={t('Interface language')}><Tabs<Tongue | 'system'> label={t('Interface language')} value={chosenTongue() ?? 'system'} options={[['system', t('System')], ...TONGUES]} onChange={(next) => chooseTongue(next === 'system' ? null : next)} /></Row>
        <Row name={t('Accent')}><Accent /></Row>
        <Row name={t('Shortcuts')}><Keys of={KEYS.guide} /><Button kind="plain" onClick={openShortcuts}>{t('Open')}</Button></Row>
      </Group>
      <Group name={t('Writing font')}>
        <div className="faces" data-name={t('Writing font')} role="group" aria-label={t('Writing font')}>
          {FONT_NAMES.map(([id, name]) => (
            <button key={id} type="button" data-id={id} aria-pressed={font === id} onClick={() => sync.set({ font: id })}>
              <span aria-hidden="true">{t('Aa')}</span>
              {name}
            </button>
          ))}
        </div>
      </Group>
    </>
  );
}

// --- Languages -------------------------------------------------------------------------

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

function Languages() {
  const { sync } = useWorld();
  const { languages, translate } = useSettings();
  const [main, ...others] = languages as [string, ...string[]];
  return (
    <Group name={t('Languages')}>
      <Row name={t('Writing language')}>
        <Pop label={t('Writing language')} className="hang-picker" placement="bottom-end" button={(props) => <Button {...props}>{ownName(main)}<Icon name="down" size={12} /></Button>}>
          {(close) => <PickLanguage without={[main]} onPick={(code) => { sync.set({ languages: [code, ...others.filter((other) => other !== code)] }); close(); }} />}
        </Pop>
      </Row>
      <Row name={t('Translations')}>
        <span className="chips">
          {others.map((code) => (
            <button key={code} type="button" className="chip" title={t('Remove {name}', { name: languageName(code) })} onClick={() => sync.set({ languages: languages.filter((other) => other !== code) })}>{ownName(code)}<Icon name="close" size={10} /></button>
          ))}
          <Pop label={t('Add translation')} className="hang-picker" placement="bottom-end" button={(props) => <Button icon="plus" label={t('Add translation')} {...props} />}>
            {(close) => <PickLanguage without={languages} onPick={(code) => { sync.set({ languages: [...languages, code] }); close(); }} />}
          </Pop>
        </span>
      </Row>
      {others.length > 0 && <Row name={t('Translate new posts')}><Switch label={t('Translate new posts')} on={translate} onChange={(on) => sync.set({ translate: on })} /></Row>}
    </Group>
  );
}

// --- What not every site has -----------------------------------------------------------------

const EXTRAS: [keyof Pick<SettingsFields, 'music' | 'credits' | 'comments'>, string][] = [['music', 'Apple Music'], ['credits', t('AI credits')], ['comments', t('Comments')]];

function Extras() {
  const { sync } = useWorld();
  const settings = useSettings();
  return (
    <Group name={t('Features')}>
      {EXTRAS.map(([key, name]) => <Row key={key} name={name}><Switch label={name} on={settings[key]} onChange={(on) => sync.set({ [key]: on })} /></Row>)}
    </Group>
  );
}

// --- Import --------------------------------------------------------------------------------------

const TAKES = '.json,.xml,.zip,.md,.markdown,.mdx,.txt,.html,.htm';

function Import() {
  const world = useWorld();
  const files = React.useRef<HTMLInputElement>(null);
  const [shelf, setShelf] = React.useState<Shelf | null>(null);
  const [reading, setReading] = React.useState(false);
  const [over, setOver] = React.useState(false);
  const [home, setHome] = React.useState(() => (world.library.site.post.startsWith(world.library.origin) ? '' : URL.parse(world.library.site.post)?.origin ?? ''));
  const [fetchFiles, setFetchFiles] = React.useState(true);
  const [adopt, setAdopt] = React.useState(true);
  const spaces = useSpaces();
  const [into, setInto] = React.useState<string>(MAIN);
  const space = spaces.find(({ id }) => id === into) ?? spaces[0];
  const goesOut = space?.kind !== 'notes';
  const [step, setStep] = React.useState<number | null>(null);
  const [done, setDone] = React.useState<(Imported & { left: Shelf['left'] }) | null>(null);
  const old = home.trim().replace(/\/+$/u, '');
  const lost = Boolean(shelf?.home) && !/^https?:\/\/[^/]/iu.test(old);
  const live = shelf?.posts.filter((post) => post.live).length ?? 0;
  const count = shelf?.posts.length ?? 0;

  const look = async (picked: File[]) => {
    if (!picked.length) return;
    setDone(null);
    setReading(true);
    try {
      const { readShelf } = await late(() => import('./outside/import.ts'));
      setShelf(await readShelf(picked));
    } catch {
      say(t('No posts found'), { bad: true });
    } finally {
      setReading(false);
    }
  };

  const run = async () => {
    if (!shelf || !space) return;
    setStep(0);
    try {
      const { answers, bringIn } = await late(() => import('./outside/import.ts'));
      if (fetchFiles && !await answers(shelf, old)) {
        say(t('No pictures found at the old site'), { bad: true });
        return;
      }
      const result = await bringIn(world, shelf, old, space, { fetchFiles, onStep: setStep });
      // The server has to have every text before it can call them published.
      while (world.sync.status !== 'synced') await new Promise((resolve) => { window.setTimeout(resolve, 200); });
      if (adopt) for (const id of result.live) await api.adopt(id);
      setDone({ ...result, left: shelf.left });
      setShelf(null);
    } catch {
      say(t('Import interrupted, choose the files again to go on'), { bad: true });
    } finally {
      setStep(null);
    }
  };

  return (
    <Group name={t('Import')}>
      <input ref={files} type="file" accept={TAKES} multiple hidden onChange={(event) => { const picked = [...event.target.files ?? []]; event.target.value = ''; void look(picked); }} />
      {!shelf && (
        <div
          className="set-row set-drop"
          data-over={over || undefined}
          onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setOver(true); } }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => { event.preventDefault(); setOver(false); void look([...event.dataTransfer.files]); }}
        >
          <span>WordPress, Ghost, Markdown, HTML</span>
          <div><Button kind="plain" disabled={reading} onClick={() => files.current?.click()}>{reading ? t('Reading') : t('Choose files')}</Button></div>
        </div>
      )}
      {shelf && (
        <div className="set-key">
          <p>{listed([shelf.from, t('{n} post|{n} posts', { n: count }), ...(live && goesOut ? [t('{n} published', { n: live })] : [])])}</p>
          {shelf.home && <label>{t('Old site')}<input className="field" type="url" placeholder="https://" value={home} onChange={(event) => setHome(event.target.value)} /></label>}
          {spaces.length > 1 && space && (
            <div className="set-into">
              <span>{t('Into')}</span>
              <Pop label={t('Into')} button={(props) => <Button {...props}><SpaceIcon space={space} />{spaceName(space)}<Icon name="down" size={12} /></Button>}>
                {(close) => <Menu onDone={close} items={spaces.map((other) => ({ id: other.id, label: spaceName(other), icon: <SpaceIcon space={other} />, checked: other.id === space.id, run: () => setInto(other.id) }))} />}
              </Pop>
            </div>
          )}
          {Boolean(shelf.keeps?.length) && <label className="set-check"><input type="checkbox" checked={fetchFiles} onChange={(event) => setFetchFiles(event.target.checked)} />{t('Bring pictures and media over')}</label>}
          {live > 0 && goesOut && <label className="set-check"><input type="checkbox" checked={adopt} onChange={(event) => setAdopt(event.target.checked)} />{t('Keep published ones published')}</label>}
          <div>
            <Button kind="main" disabled={step !== null || lost} onClick={() => void run()}>{step === null ? t('Import') : `${step}/${count}`}</Button>
            <Button disabled={step !== null} onClick={() => setShelf(null)}>{t('Cancel')}</Button>
          </div>
        </div>
      )}
      {done && (
        <p className="set-note">
          {t('Imported {n} post|Imported {n} posts', { n: done.posts })}{done.translations > 0 && ` · ${t('{n} translation|{n} translations', { n: done.translations })}`}
          {done.skipped.length > 0 && ` · ${t('Skipped: {names}', { names: listed(done.skipped) })}`}
          {done.closed > 0 && ` · ${t('{n} restricted, now a draft|{n} restricted, now drafts', { n: done.closed })}`}
          {done.away > 0 && ` · ${t('{n} file still at the old site|{n} files still at the old site', { n: done.away })}`}
          {done.left && done.left.pages + done.left.comments > 0 && ` · ${t('Left out: {names}', { names: listed([
            ...(done.left.pages ? [t('{n} page|{n} pages', { n: done.left.pages })] : []),
            ...(done.left.comments ? [t('{n} comment|{n} comments', { n: done.left.comments })] : []),
          ]) })}`}
        </p>
      )}
    </Group>
  );
}

// --- Export --------------------------------------------------------------------------------------

/** Everything as files: a page of Markdown for each text, and what came with them. */
function Export() {
  const posts = usePosts();
  const [media, setMedia] = React.useState(true);
  return (
    <Group name={t('Export')}>
      <Row name={t('Pictures and media')}><Switch label={t('Pictures and media')} on={media} onChange={setMedia} /></Row>
      <Row name="Markdown + JSON">
        <span className="set-aside">{t('{n} post|{n} posts', { n: posts.length })}</span>
        <a className="button button-main" href={`/api/export${media ? '' : '?media=0'}`} download>{t('Download')}</a>
      </Row>
    </Group>
  );
}

const General = () => <><Site /><Languages /><Extras /></>;
const Transfer = () => <><Import /><Export /></>;

// --- The page ---------------------------------------------------------------------------------------

/** For a phone in the other hand: scan, and it is in. */
function LinkDialog({ onClose }: { onClose: () => void }) {
  const [link, setLink] = React.useState('');
  const [code, setCode] = React.useState('');
  React.useEffect(() => {
    api.loginLink().then(async (made) => {
      const { renderSVG } = await late(() => import('uqr'));
      setCode(URL.createObjectURL(new Blob([renderSVG(made, { border: 0, blackColor: '#1c1b1a', whiteColor: 'transparent' })], { type: 'image/svg+xml' })));
      setLink(made);
    }, () => { failed(); onClose(); });
  }, [onClose]);
  React.useEffect(() => () => { if (code) URL.revokeObjectURL(code); }, [code]);
  return (
    <Dialog onClose={onClose} className="dialog-link" label={t('Sign in on another device')}>
      <h2>{t('Sign in on another device')}</h2>
      <div className="link-code">{code && <img src={code} alt={t('QR code of the sign-in link')} />}</div>
      <p>{t('Scan with the other device within 10 minutes')}</p>
      <div>
        <Button onClick={onClose}>{t('Done')}</Button>
        <Button kind="plain" icon="copy" disabled={!link} onClick={() => void navigator.clipboard.writeText(link).then(() => say(t('Copied')))}>{t('Copy link')}</Button>
      </div>
    </Dialog>
  );
}

function PasswordDialog({ person, onClose, onDone }: { person: Person; onClose: () => void; onDone: () => void }) {
  const [password, setPassword] = React.useState('');
  const [short, setShort] = React.useState(false);
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < LEAST_PASSWORD) return setShort(true);
    void api.setPassword(password).then(() => { say(t('Saved')); onDone(); }, failed);
  };
  return (
    <Dialog onClose={onClose} className="dialog-sure" label={t('Password')}>
      <h2>{t('Password')}</h2>
      <form className="dialog-password" onSubmit={save} noValidate>
        <input hidden type="email" autoComplete="username" value={person.email} readOnly />
        <input className="field" type="password" autoComplete="new-password" autoFocus aria-label={t('Password')} value={password} onChange={(event) => { setShort(false); setPassword(event.target.value); }} />
        <p role={short ? 'alert' : undefined}>{t('At least {n} characters', { n: LEAST_PASSWORD })}</p>
        <div><Button onClick={onClose}>{t('Cancel')}</Button><Button kind="main" type="submit">{t('Save')}</Button></div>
      </form>
    </Dialog>
  );
}

function Account() {
  const me = useQuery(ask.me);
  const person = me.data;
  const setPerson = (next: Person) => void heard(ask.me, next);
  const [changing, setChanging] = React.useState(false);
  const { sync } = useWorld();
  const rename = (set: Partial<Pick<Person, 'name' | 'email' | 'face'>>) => {
    if (!person) return;
    api.saveAccount({ name: person.name, email: person.email, ...set }).then(setPerson, (error) => {
      if (error instanceof Refused && error.data.error === 'email') say(t('Check the email address'), { bad: true });
      else failed();
    });
  };
  const { data: seen } = useQuery(ask.devices);
  const [linking, setLinking] = React.useState(false);
  const load = React.useCallback(() => askAgain(ask.devices), []);
  const [all, setAll] = React.useState(false);
  const devices = seen?.devices ?? [{ id: '', device: '', createdAt: null, seenAt: null, here: true }];
  // The one in hand first, then by when they were last here.
  const sorted = [...devices.filter((device) => device.here), ...devices.filter((device) => !device.here)];
  const others = sorted.filter((device) => !device.here);
  const endOthers = () => void Promise.all(others.map((device) => api.signOutDevice(device.id))).then(() => { load(); say(t('Signed out')); }, failed);
  const endLink = React.useCallback(() => { setLinking(false); load(); }, [load]);
  const add = () => void addPasskey().then((added) => { if (added) { say(t('Added')); load(); } }, failed);
  const leave = async () => {
    const waits = sync.status !== 'synced' || (await Promise.all([sync.unsent(), filesWaiting()]).catch(() => [true])).some(Boolean);
    if (waits && !await sure(t('Sign out?'), t('Sign out'), t('Some changes are not synced yet and will be lost'))) return;
    void api.logout().catch(() => undefined).then(() => sync.signOut()).then(() => {
      localStorage.removeItem('library');
      window.location.assign('/');
    });
  };
  return (
    <Group>
      <NoAnswer to={me} />
      {person && (
        <>
          <Row name={t('Face')}><FacePicker face={person.face} size={36} onChange={(face) => { setPerson({ ...person, face }); rename({ face }); }} /></Row>
          <Row name={t('Your name')}><Line label={t('Your name')} value={person.name} check={(name) => (name ? { good: name } : { bad: t('Required') })} onSave={(name) => rename({ name })} /></Row>
          <Row name={t('Email')}><Line label={t('Email')} value={person.email} check={(email) => (email ? { good: email } : { bad: t('Required') })} onSave={(email) => rename({ email })} /></Row>
          <Row name={t('Password')}>
            {person.password && Boolean(seen?.passkeys.length) && <Button onClick={() => void api.dropPassword().then(() => { askAgain(ask.me); say(t('Removed')); }, failed)}>{t('Remove')}</Button>}
            <Button kind="plain" onClick={() => setChanging(true)}>{person.password ? t('Change@password') : t('Set@password')}</Button>
          </Row>
          {changing && <PasswordDialog person={person} onClose={() => setChanging(false)} onDone={() => { setChanging(false); askAgain(ask.me); }} />}
        </>
      )}
      <Row name={t('Passkey')}><Button kind="plain" onClick={add}>{t('Add')}</Button></Row>
      {seen?.passkeys.map((key) => (
        <div key={key.id} className="set-row set-under">
          <Icon name="key" />
          <span>{key.device || t('Passkey')}<span>{t('Added {when}', { when: ago(key.createdAt) })}</span></span>
          <div><Button icon="trash" label={t('Remove {name}', { name: key.device || t('Passkey') })} onClick={() => void api.removePasskey(key.id).then(() => { load(); say(t('Removed')); }, failed)} /></div>
        </div>
      ))}
      <Row name={t('Devices')}>
        {others.length > 1 && <Button onClick={endOthers}>{t('Sign out others')}</Button>}
        <Button kind="plain" onClick={() => setLinking(true)}>{t('Sign in on another device')}</Button>
      </Row>
      {(all || sorted.length < 7 ? sorted : sorted.slice(0, 5)).map((device) => (
        <div key={device.id} className="set-row set-under">
          <Icon name="device" />
          <span>{device.device || (device.here ? '' : t('Unknown device'))}<span>{device.here ? t('This device') : device.seenAt ? ago(device.seenAt) : ''}</span></span>
          <div>{device.here
            ? <Button onClick={() => void leave()}>{t('Sign out')}</Button>
            : <Button onClick={() => void api.signOutDevice(device.id).then(() => { load(); say(t('Signed out')); }, failed)}>{t('Sign out@other')}</Button>}</div>
        </div>
      ))}
      {!all && sorted.length > 6 && <div className="set-row set-under"><Button onClick={() => setAll(true)}>{t('{n} more', { n: sorted.length - 5 })}</Button></div>}
      {linking && <LinkDialog onClose={endLink} />}
    </Group>
  );
}

/** With the reader of block files, which nothing else needs. */
const Blocks = React.lazy(() => late(() => import('./Blocks.tsx')).then((page) => ({ default: page.Blocks })));

const PAGES: Record<Section, React.ComponentType<{ item?: string }>> = { look: Look, account: Account, site: General, authors: Authors, people: People, blocks: Blocks, sites: Sites, agents: Agents, storage: StoragePage, transfer: Transfer };

export function Settings({ section, item, sideOpen }: { section: Section; item?: string; sideOpen: boolean }) {
  const world = useWorld();
  const Page = PAGES[section];
  return (
    <>
      <Head sideOpen={sideOpen}>
        {/* The sidebar lists the others, as long as it is there. */}
        {!sideOpen && (
          <Pop label={t('Settings')} button={(props) => <Button {...props}>{t('Settings')}<Icon name="down" size={12} /></Button>}>
            {(close) => (
              <Menu
                onDone={close}
                items={[
                  ...scopesFor(world).flatMap((scope, index) => scope.sections.map(([id, label, icon], at) => ({ id, label, icon, checked: id === section, apart: index > 0 && at === 0, run: () => go(to.settings(id)) }))),
                ]}
              />
            )}
          </Pop>
        )}
        {item && <nav className="path" aria-label={t('Where it is')}><Link to={to.settings(section)}><Icon name="left" />{SECTION_NAMES[section]}</Link></nav>}
      </Head>
      <div className="scroll">
        <div className="sets">
          {!item && <h1>{SECTION_NAMES[section]}<Ask of={section} /></h1>}
          <React.Suspense><Page key={section} item={item} /></React.Suspense>
        </div>
      </div>
    </>
  );
}
