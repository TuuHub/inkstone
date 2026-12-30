// All that is kept: files and where they lie, copies of the library, and the
// ways in from another place and out again.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { MAIN } from '#core/shared/model.ts';
import { listed, sentence, t, tellIn } from '#core/shared/words.ts';
import { ask, heard } from '../answers.ts';
import { api } from '../api.ts';
import { Ask, openDoc } from '../Docs.tsx';
import { toldIn } from '../docs.ts';
import { Icon } from '#ui/icons.tsx';
import { sure } from '#ui/Over.tsx';
import { allows, usePosts, useWorld } from '../library.tsx';
import { deviceNow } from '../device.ts';
import { logText } from '../log.ts';
import { dropped } from '#import/drop.ts';
import type { Imported, Shelf } from '../outside/import.ts';
import { Comes, Group, SetRow as Row } from '../parts.tsx';
import { SpaceIcon, spaceName, useSpaces } from '../spaces.tsx';
import { late, renewSoon } from '../sync/renew.ts';
import { Button, CopyButton, Menu, NARROW, Pic, Pics, Pop, say, SwitchRow, Unfold, useMedia } from '../ui/ui.tsx';
import { bring } from './bring.ts';
import { failed, showWhole } from './parts.tsx';
import { Backups } from './Copies.tsx';
import { PhotoKey } from './PhotoKey.tsx';
import { Storage } from './Storage.tsx';
import { Usage } from './Usage.tsx';

// --- In --------------------------------------------------------------------------------------

/** What each gives away is told apart by looking, so any of them may be dropped on any other. */
const PLACES: [name: string, accept: string, path: string, folders?: true][] = [
  ['Ghost', '.json,.zip', 'M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm.256 2.313c2.47.005 5.116 2.008 5.898 2.962l.244.3c1.64 1.994 3.569 4.34 3.569 6.966 0 3.719-2.98 5.808-6.158 7.508-1.433.766-2.98 1.508-4.748 1.508-4.543 0-8.366-3.569-8.366-8.112 0-.706.17-1.425.342-2.15.122-.515.244-1.033.307-1.549.548-4.539 2.967-6.795 8.422-7.408a4.29 4.29 0 01.49-.026Z'],
  ['WordPress', '.xml,.zip', 'M21.469 6.825c.84 1.537 1.318 3.3 1.318 5.175 0 3.979-2.156 7.456-5.363 9.325l3.295-9.527c.615-1.54.82-2.771.82-3.864 0-.405-.026-.78-.07-1.11m-7.981.105c.647-.03 1.232-.105 1.232-.105.582-.075.514-.93-.067-.899 0 0-1.755.135-2.88.135-1.064 0-2.85-.15-2.85-.15-.585-.03-.661.855-.075.885 0 0 .54.061 1.125.09l1.68 4.605-2.37 7.08L5.354 6.9c.649-.03 1.234-.1 1.234-.1.585-.075.516-.93-.065-.896 0 0-1.746.138-2.874.138-.2 0-.438-.008-.69-.015C4.911 3.15 8.235 1.215 12 1.215c2.809 0 5.365 1.072 7.286 2.833-.046-.003-.091-.009-.141-.009-1.06 0-1.812.923-1.812 1.914 0 .89.513 1.643 1.06 2.531.411.72.89 1.643.89 2.977 0 .915-.354 1.994-.821 3.479l-1.075 3.585-3.9-11.61.001.014zM12 22.784c-1.059 0-2.081-.153-3.048-.437l3.237-9.406 3.315 9.087c.024.053.05.101.078.149-1.12.393-2.325.609-3.582.609M1.211 12c0-1.564.336-3.05.935-4.39L7.29 21.709C3.694 19.96 1.212 16.271 1.211 12M12 0C5.385 0 0 5.385 0 12s5.385 12 12 12 12-5.385 12-12S18.615 0 12 0'],
  ['Markdown', '.md,.markdown,.mdx,.txt,.zip', 'M22.27 19.385H1.73A1.73 1.73 0 010 17.655V6.345a1.73 1.73 0 011.73-1.73h20.54A1.73 1.73 0 0124 6.345v11.308a1.73 1.73 0 01-1.73 1.731zM5.769 15.923v-4.5l2.308 2.885 2.307-2.885v4.5h2.308V8.078h-2.308l-2.307 2.885-2.308-2.885H3.46v7.847zM21.232 12h-2.309V8.077h-2.307V12h-2.308l3.461 4.039z', true],
  ['Typst', '.typ,.bib,.zip', 'M8.2 3.6 13 1.500v4.700h4.700v2.500H13v8.200c0 1.900.8 2.900 2.300 2.900 1 0 1.900-.4 2.800-1.100l.9 1.300c-1.500 1.700-3.400 2.500-5.500 2.500-3.400 0-5.300-1.800-5.300-5.200V8.700H5.300V6.900l2.900-.8V3.600Z', true],
  ['HTML', '.html,.htm,.zip', 'M1.5 0h21l-1.91 21.563L11.977 24l-8.564-2.438L1.5 0zm7.031 9.75l-.232-2.718 10.059.003.23-2.622L5.412 4.41l.698 8.01h9.126l-.326 3.426-2.91.804-2.955-.81-.188-2.11H6.248l.33 4.171L12 19.351l5.379-1.443.744-8.157H8.531z', true],
];

/** What was found in the files, and what is to become of it. */
function Found({ shelf, onDone, onLeave }: { shelf: Shelf; onDone: (done: Imported) => void; onLeave: () => void }) {
  const world = useWorld();
  const spaces = useSpaces().filter(({ id }) => allows(world, 'write', id));
  const [home, setHome] = React.useState(() => (world.library.site.post.startsWith(world.library.origin) ? '' : URL.parse(world.library.site.post)?.origin ?? ''));
  const [fetchFiles, setFetchFiles] = React.useState(true);
  const [adopt, setAdopt] = React.useState(true);
  const [into, setInto] = React.useState<string>(MAIN);
  const [step, setStep] = React.useState<number | null>(null);
  const space = spaces.find(({ id }) => id === into) ?? spaces[0];
  const goesOut = space?.kind !== 'notes';
  const old = home.trim().replace(/\/+$/u, '');
  const lost = Boolean(shelf.home) && !/^https?:\/\/[^/]/iu.test(old);
  const live = shelf.posts.filter((post) => post.live).length;
  const count = shelf.posts.length;
  const pages = shelf.posts.filter((post) => post.page).length;
  const run = async () => {
    if (!space) return;
    setStep(0);
    try {
      const { answers } = await late(() => import('../outside/import.ts'));
      if (fetchFiles && !await answers(shelf, old)) say(t('No pictures found at the old site'), { bad: true });
      else return onDone(await bring(world, shelf, old, space, { fetchFiles, adopt, onStep: setStep }));
    } catch {
      say(t('Import interrupted, choose the files again to continue'), { bad: true });
      onLeave();
    }
    setStep(null);
  };
  return (
    <div className="set-box">
      <div className="set-row set-tall"><span className="set-who"><b>{listed(shelf.from)}</b><small>{sentence([t('{n} post|{n} posts', { n: count - pages }), ...(pages ? [t('{n} page|{n} pages', { n: pages })] : []), ...(live && goesOut ? [t('{n} published', { n: live })] : [])])}</small></span></div>
      {shelf.home && <label className="set-row"><span>{t('Old site')}</span><input className="field" type="url" placeholder="https://" value={home} onChange={(event) => setHome(event.target.value)} /></label>}
      {spaces.length > 1 && space && (
        <Row name={t('Into')}>
          <Pop label={t('Into')} placement="bottom-end" button={(props) => <Button kind="plain" {...props}><SpaceIcon space={space} />{spaceName(space)}<Icon name="down" small /></Button>}>
            {(close) => <Menu onDone={close} items={spaces.map((other) => ({ id: other.id, label: spaceName(other), icon: <SpaceIcon space={other} />, checked: other.id === space.id, run: () => setInto(other.id) }))} />}
          </Pop>
        </Row>
      )}
      {Boolean(shelf.keeps?.length) && <SwitchRow name={t('Include pictures and media')} on={fetchFiles} onChange={setFetchFiles} />}
      {live > 0 && goesOut && <SwitchRow name={t('Keep published status')} on={adopt} onChange={setAdopt} />}
      <div className="set-row site-end">
        <Button disabled={step !== null} onClick={onLeave}>{t('Cancel')}</Button>
        <Button kind="main" disabled={step !== null || lost} onClick={() => void run()}>{step === null ? t('Import') : `${step}/${count}`}</Button>
      </div>
    </div>
  );
}

const resultOf = (done: Imported, left: Shelf['left']): string => sentence([
  t('Imported {n} post|Imported {n} posts', { n: done.posts - done.pages }),
  ...(done.pages ? [t('{n} page|{n} pages', { n: done.pages })] : []),
  ...(done.translations ? [t('{n} translation|{n} translations', { n: done.translations })] : []),
  ...(done.skipped.length ? [t('Skipped: {names}', { names: listed(done.skipped) })] : []),
  ...(done.numbered.length ? [t('New address: {names}', { names: listed(done.numbered) })] : []),
  ...(done.closed ? [t('{n} restricted, now a draft|{n} restricted, now drafts', { n: done.closed })] : []),
  ...(done.away ? [t('{n} file still at the old site|{n} files still at the old site', { n: done.away })] : []),
  ...(done.full ? [t('Storage full')] : []),
  ...(left && left.pages + left.comments ? [t('Left out: {names}', { names: listed([
    ...(left.pages ? [t('{n} empty page|{n} empty pages', { n: left.pages })] : []),
    ...(left.comments ? [t('{n} comment|{n} comments', { n: left.comments })] : []),
  ]) })] : []),
]);

function Import() {
  const narrow = useMedia(NARROW);
  const files = React.useRef<HTMLInputElement>(null);
  const [shelf, setShelf] = React.useState<Shelf | null>(null);
  const [reading, setReading] = React.useState(false);
  const [over, setOver] = React.useState<string | null>(null);
  const [said, setSaid] = React.useState('');
  const look = async (given: File[] | Promise<File[]>) => {
    setSaid('');
    setReading(true);
    try {
      const picked = await given;
      if (!picked.length) return;
      const { readShelf } = await late(() => import('../outside/import.ts'));
      setShelf(await readShelf(picked));
    } catch {
      say(t('No posts found'), { bad: true });
    } finally {
      setReading(false);
    }
  };
  const pick = (accept: string, folder = false) => { const input = files.current!; input.accept = accept; input.webkitdirectory = folder; input.click(); };
  return (
    <Group name={t('Import')} bare about={<Ask of="transfer" />}>
      <input ref={files} type="file" multiple hidden onChange={(event) => { const picked = [...event.target.files ?? []]; event.target.value = ''; void look(picked); }} />
      {shelf ? <Found shelf={shelf} onDone={(done) => { setSaid(resultOf(done, shelf.left)); setShelf(null); }} onLeave={() => setShelf(null)} /> : (
        <Pics label={t('Import from')} inRow={narrow ? 3 : 5} tall={72}>
          {PLACES.map(([name, accept, path, folders]) => {
            const tile = (onPick: () => void, opens?: object) => <Pic
              key={name}
              name={name}
              onPick={onPick}
              {...opens}
              disabled={reading}
              data-over={over === name || undefined}
              onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setOver(name); } }}
              onDragLeave={() => setOver(null)}
              onDrop={(event) => { event.preventDefault(); setOver(null); void look(dropped(event.dataTransfer)); }}
            ><svg viewBox="0 0 24 24" width={26} height={26}><path fill="currentColor" d={path} /></svg></Pic>;
            return !folders ? tile(() => pick(accept)) : (
              <Pop key={name} label={name} button={({ onClick, ...opens }) => tile(onClick, opens)}>
                {(close) => <Menu onDone={close} items={[{ id: 'files', label: t('Files'), icon: 'file', run: () => pick(accept) }, { id: 'folder', label: t('Folder'), icon: 'folder', run: () => pick('', true) }]} />}
              </Pop>
            );
          })}
        </Pics>
      )}
      {(reading || said) && <p className="set-said" role="status">{reading ? t('Reading') : said}</p>}
    </Group>
  );
}

// --- Out -----------------------------------------------------------------------------------------

/** Everything as files: a page of Markdown for each text, and what came with them. */
function Export() {
  const posts = usePosts();
  const [media, setMedia] = React.useState(true);
  return (
    <Group name={t('Export')}>
      <SwitchRow name={t('Include pictures and media')} icon="image" on={media} onChange={setMedia} />
      <Row name={t('All posts')} icon="posts">
        <span className="set-aside">{t('{n} post|{n} posts', { n: posts.length })}</span>
        <a className="button button-plain" href={`/api/export${media ? '' : '?media=0'}`} download>{t('Export')}</a>
      </Row>
    </Group>
  );
}

/** Which version this is, and what happened here lately, for whoever looks for a fault in it. That there is a newer one is said here and nowhere else. */
function Runs() {
  const asked = useQuery(ask.runs);
  const { data } = asked;
  const { demo, owner } = useWorld().library;
  const { data: copies } = useQuery({ ...ask.backups, enabled: owner });
  const now = data?.now;
  const newer = data?.newer;
  const [show, setShow] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const offered = owner && Boolean(data?.update);
  const manual = owner && !offered && newer ? data?.manual : undefined;
  const under = Boolean(newer) && data?.update === 'under way';
  const was = React.useRef({ now, under });
  React.useEffect(() => {
    const before = was.current;
    was.current = { now, under };
    if (!before.now || !now) return;
    // What is open here is still the page of the version before.
    if (now !== before.now) void renewSoon();
    else if (before.under && !under) say(t('Update failed. You are still on {version}', { version: now }), { bad: true });
  }, [now, under]);
  const update = async () => {
    const about = copies === null ? t('Nothing is backed up automatically here. Export your posts first') : t('Your posts are backed up first. This page reloads when it is done');
    if (!newer || !await sure(t('Update to {version}?', { version: newer.version }), t('Update'), about, undefined, 'main')) return;
    setSending(true);
    try {
      await api.update().then((next) => heard(ask.runs, next), failed);
    } finally {
      setSending(false);
    }
  };
  return (data || !demo) && (<>
    <Comes of={asked} />
    <Group name={t('Version')} about={<Ask of="server" at="Update" />}>
      {data && (
        <Row name={data.now} icon="tag">
          {newer
            ? (
              <>
                <Button kind={offered || manual ? 'quiet' : 'plain'} onClick={() => void window.open(newer.url, '_blank', 'noopener')}>{offered || manual ? newer.version : t('{version} is out', { version: newer.version })}<Icon name="out" /></Button>
                {(offered || manual) && (
                  <Button kind="plain" aria-expanded={manual ? show : undefined} disabled={under || sending} onClick={() => { if (manual) setShow(!show); else void update(); }}>
                    {manual ? t('How to update') : under || sending ? t('Updating') : t('Update')}
                  </Button>
                )}
              </>
            )
            : data.asked && <span className="set-aside">{t('Up to date')}</span>}
        </Row>
      )}
      {manual && newer && <Unfold open={show}>
        <div ref={showWhole} className="set-key">
          <p>{manual === 'cloudflare'
            ? t('Export your posts, then rebuild the worker. If the version is pinned, change it first')
            : manual === 'docker'
              ? t('Set the new image in your compose file or hosting panel, then redeploy')
              : t('Check out the release tag, install dependencies, rebuild and restart the server')}</p>
          <div>
            <Button onClick={() => openDoc('server', tellIn(toldIn)('From the settings'))}>{t('Set up updates')}</Button>
            <CopyButton kind="plain" text={manual === 'docker' ? `ghcr.io/tuuhub/inkstone:${newer.version}` : manual === 'source' ? `v${newer.version}` : newer.version}>
              {manual === 'docker' ? t('Copy image name') : manual === 'source' ? t('Copy release tag') : t('Copy version')}
            </CopyButton>
          </div>
        </div>
      </Unfold>}
      {!demo && <Row name={t('Log')} icon="ordered"><CopyButton kind="plain" icon={null} text={async () => `Inkstone ${data?.now ?? ''}, ${await deviceNow()}\n\n${logText()}`}>{t('Copy')}</CopyButton></Row>}
    </Group>
  </>);
}

export function Data() {
  const world = useWorld();
  return (
    <>
      {allows(world, 'manage', 'all') && <><Storage /><Usage /></>}
      {world.library.owner && <PhotoKey />}
      {world.library.owner && <Backups />}
      <Import />
      <Export />
      {allows(world, 'manage', 'all') && <Runs />}
    </>
  );
}
