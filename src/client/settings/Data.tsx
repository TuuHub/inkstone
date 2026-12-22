// All that is kept: files and where they lie, copies of the library, and the
// ways in from another place and out again.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { MAIN } from '../../shared/model.ts';
import { listed, sentence, t } from '../../shared/words.ts';
import { ask, heard } from '../answers.ts';
import { api, type Backups as Plan } from '../api.ts';
import { Ask } from '../Docs.tsx';
import { Icon } from '../icons.tsx';
import { allows, usePosts, useWorld } from '../library.tsx';
import type { Imported, Shelf } from '../outside/import.ts';
import { Choose, Group, SetRow as Row, Tabs } from '../parts.tsx';
import { SpaceIcon, spaceName, useSpaces } from '../spaces.tsx';
import { late } from '../sync/renew.ts';
import { Button, Menu, moment, Pop, say } from '../ui/ui.tsx';
import { bring } from './bring.ts';
import { failed, Pic, Pics, SwitchRow } from './parts.tsx';
import { Storage } from './Storage.tsx';

// --- Copies ------------------------------------------------------------------------------

const EVERY: [Plan['every'], string][] = [['day', t('Daily')], ['week', t('Weekly')], ['off', t('Off')]];
const ALL = 'all';
const KEEPS = [14, 30];

function Backups() {
  const { data } = useQuery(ask.backups);
  const [picked, setPicked] = React.useState<string | null>(null);
  // At the edge the platform keeps its own.
  if (!data) return null;
  const { every, keep, copies } = data;
  const plan = (set: Partial<Pick<Plan, 'every' | 'keep'>>) => void api.planBackups(set).then((next) => heard(ask.backups, next), failed);
  const copy = copies.find(({ name }) => name === picked) ?? copies[0];
  return (
    <Group name={t('Backups')}>
      <Row name={t('Back up')} icon="loop"><Tabs label={t('Back up')} value={every} options={EVERY} onChange={(next) => plan({ every: next })} /></Row>
      <Row name={t('Keep@copies')} icon="archive">
        <Choose
          label={t('Keep@copies')}
          value={keep === null ? ALL : String(keep)}
          options={[...[...new Set([...KEEPS, ...(keep === null ? [] : [keep])])].sort((a, b) => a - b).map((n): [string, string] => [String(n), t('{n} copy|{n} copies', { n })]), [ALL, t('All@copies')]]}
          onChange={(next) => plan({ keep: next === ALL ? null : Number(next) })}
        />
      </Row>
      <Row name={t('Last backup')} icon="clock">
        {copy ? (
          <>
            {copies.length > 1
              ? <Choose label={t('Last backup')} value={copy.name} options={copies.map(({ name, at }) => [name, moment(at)])} onChange={setPicked} />
              : <span className="set-aside">{moment(copy.at)}</span>}
            <a className="button button-plain" href={`/api/backups/${copy.name}`} download>{t('Download')}</a>
          </>
        ) : <span className="set-aside">{t('None yet')}</span>}
      </Row>
    </Group>
  );
}

// --- In --------------------------------------------------------------------------------------

/** What each gives away is told apart by looking, so any of them may be dropped on any other. */
const PLACES: [string, string, string][] = [
  ['Ghost', '.json,.zip', 'M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm.256 2.313c2.47.005 5.116 2.008 5.898 2.962l.244.3c1.64 1.994 3.569 4.34 3.569 6.966 0 3.719-2.98 5.808-6.158 7.508-1.433.766-2.98 1.508-4.748 1.508-4.543 0-8.366-3.569-8.366-8.112 0-.706.17-1.425.342-2.15.122-.515.244-1.033.307-1.549.548-4.539 2.967-6.795 8.422-7.408a4.29 4.29 0 01.49-.026Z'],
  ['WordPress', '.xml,.zip', 'M21.469 6.825c.84 1.537 1.318 3.3 1.318 5.175 0 3.979-2.156 7.456-5.363 9.325l3.295-9.527c.615-1.54.82-2.771.82-3.864 0-.405-.026-.78-.07-1.11m-7.981.105c.647-.03 1.232-.105 1.232-.105.582-.075.514-.93-.067-.899 0 0-1.755.135-2.88.135-1.064 0-2.85-.15-2.85-.15-.585-.03-.661.855-.075.885 0 0 .54.061 1.125.09l1.68 4.605-2.37 7.08L5.354 6.9c.649-.03 1.234-.1 1.234-.1.585-.075.516-.93-.065-.896 0 0-1.746.138-2.874.138-.2 0-.438-.008-.69-.015C4.911 3.15 8.235 1.215 12 1.215c2.809 0 5.365 1.072 7.286 2.833-.046-.003-.091-.009-.141-.009-1.06 0-1.812.923-1.812 1.914 0 .89.513 1.643 1.06 2.531.411.72.89 1.643.89 2.977 0 .915-.354 1.994-.821 3.479l-1.075 3.585-3.9-11.61.001.014zM12 22.784c-1.059 0-2.081-.153-3.048-.437l3.237-9.406 3.315 9.087c.024.053.05.101.078.149-1.12.393-2.325.609-3.582.609M1.211 12c0-1.564.336-3.05.935-4.39L7.29 21.709C3.694 19.96 1.212 16.271 1.211 12M12 0C5.385 0 0 5.385 0 12s5.385 12 12 12 12-5.385 12-12S18.615 0 12 0'],
  ['Markdown', '.md,.markdown,.mdx,.txt,.zip', 'M22.27 19.385H1.73A1.73 1.73 0 010 17.655V6.345a1.73 1.73 0 011.73-1.73h20.54A1.73 1.73 0 0124 6.345v11.308a1.73 1.73 0 01-1.73 1.731zM5.769 15.923v-4.5l2.308 2.885 2.307-2.885v4.5h2.308V8.078h-2.308l-2.307 2.885-2.308-2.885H3.46v7.847zM21.232 12h-2.309V8.077h-2.307V12h-2.308l3.461 4.039z'],
  ['HTML', '.html,.htm,.zip', 'M1.5 0h21l-1.91 21.563L11.977 24l-8.564-2.438L1.5 0zm7.031 9.75l-.232-2.718 10.059.003.23-2.622L5.412 4.41l.698 8.01h9.126l-.326 3.426-2.91.804-2.955-.81-.188-2.11H6.248l.33 4.171L12 19.351l5.379-1.443.744-8.157H8.531z'],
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
      say(t('Import interrupted, choose the files again to go on'), { bad: true });
      onLeave();
    }
    setStep(null);
  };
  return (
    <div className="set-box">
      <div className="set-row set-tall"><span className="set-who"><b>{shelf.from}</b><small>{sentence([t('{n} post|{n} posts', { n: count - pages }), ...(pages ? [t('{n} page|{n} pages', { n: pages })] : []), ...(live && goesOut ? [t('{n} published', { n: live })] : [])])}</small></span></div>
      {shelf.home && <label className="set-row"><span>{t('Old site')}</span><input className="field" type="url" placeholder="https://" value={home} onChange={(event) => setHome(event.target.value)} /></label>}
      {spaces.length > 1 && space && (
        <Row name={t('Into')}>
          <Pop label={t('Into')} placement="bottom-end" button={(props) => <Button kind="plain" {...props}><SpaceIcon space={space} />{spaceName(space)}<Icon name="down" size={12} /></Button>}>
            {(close) => <Menu onDone={close} items={spaces.map((other) => ({ id: other.id, label: spaceName(other), icon: <SpaceIcon space={other} />, checked: other.id === space.id, run: () => setInto(other.id) }))} />}
          </Pop>
        </Row>
      )}
      {Boolean(shelf.keeps?.length) && <SwitchRow name={t('Bring pictures and media over')} on={fetchFiles} onChange={setFetchFiles} />}
      {live > 0 && goesOut && <SwitchRow name={t('Keep published ones published')} on={adopt} onChange={setAdopt} />}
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
  ...(done.closed ? [t('{n} restricted, now a draft|{n} restricted, now drafts', { n: done.closed })] : []),
  ...(done.away ? [t('{n} file still at the old site|{n} files still at the old site', { n: done.away })] : []),
  ...(left && left.pages + left.comments ? [t('Left out: {names}', { names: listed([
    ...(left.pages ? [t('{n} empty page|{n} empty pages', { n: left.pages })] : []),
    ...(left.comments ? [t('{n} comment|{n} comments', { n: left.comments })] : []),
  ]) })] : []),
]);

function Import() {
  const files = React.useRef<HTMLInputElement>(null);
  const [shelf, setShelf] = React.useState<Shelf | null>(null);
  const [reading, setReading] = React.useState(false);
  const [over, setOver] = React.useState<string | null>(null);
  const [said, setSaid] = React.useState('');
  const look = async (picked: File[]) => {
    if (!picked.length) return;
    setSaid('');
    setReading(true);
    try {
      const { readShelf } = await late(() => import('../outside/import.ts'));
      setShelf(await readShelf(picked));
    } catch {
      say(t('No posts found'), { bad: true });
    } finally {
      setReading(false);
    }
  };
  const pick = (accept: string) => { const input = files.current!; input.accept = accept; input.click(); };
  return (
    <Group name={t('Import')} bare tail={<Ask of="transfer" />}>
      <input ref={files} type="file" multiple hidden onChange={(event) => { const picked = [...event.target.files ?? []]; event.target.value = ''; void look(picked); }} />
      {shelf ? <Found shelf={shelf} onDone={(done) => { setSaid(resultOf(done, shelf.left)); setShelf(null); }} onLeave={() => setShelf(null)} /> : (
        <Pics label={t('Import from')} inRow={4} tall={72}>
          {PLACES.map(([name, accept, path]) => (
            <Pic
              key={name}
              name={name}
              onPick={() => pick(accept)}
              disabled={reading}
              data-over={over === name || undefined}
              onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setOver(name); } }}
              onDragLeave={() => setOver(null)}
              onDrop={(event) => { event.preventDefault(); setOver(null); void look([...event.dataTransfer.files]); }}
            ><svg viewBox="0 0 24 24" width={26} height={26}><path fill="currentColor" d={path} /></svg></Pic>
          ))}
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

export function Data() {
  const world = useWorld();
  return (
    <>
      {allows(world, 'manage', 'all') && <Storage />}
      {world.library.owner && <Backups />}
      <Import />
      <Export />
    </>
  );
}
