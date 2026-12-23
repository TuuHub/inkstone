// A site somebody has already, by its address: it is asked what it calls itself
// and which posts it has. One that is built from files goes by its repository.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { isDated } from '../../shared/model.ts';
import { freeName } from '../../shared/spaces.ts';
import { listed, relay, sentence, t } from '../../shared/words.ts';
import { ask, askAgain, useSettled } from '../answers.ts';
import { api, Refused, type SaysWrong } from '../api.ts';
import { useWorld } from '../library.tsx';
import { hasTexts, patternOf, readFeed } from '../outside/feed.ts';
import { Copied, Group } from '../parts.tsx';
import { go, to } from '../route.ts';
import { Button, say } from '../ui/ui.tsx';
import { bring, untilSynced } from './bring.ts';
import { failed, showWhole, SwitchRow, zoneHere } from './parts.tsx';

const TYPED_MS = 500;
const PATIENCE_MS = 20_000;
const FORGES = /^(?:github\.com|codeberg\.org|gitea\.com)$/u;

/** `ada/blog`, for an address that is a repository and not a page. */
function repositoryIn(url: URL): string | null {
  const [owner, name] = url.pathname.split('/').filter(Boolean);
  return owner && name && (FORGES.test(url.hostname) || name.endsWith('.git')) ? `${owner}/${name.replace(/\.git$/u, '')}` : null;
}

/** `drafts: has to be at this site`, of the file a site describes itself in. */
export const saidWrong = ({ name, why }: SaysWrong): string => `inkstone.json: ${[name, relay(why)].filter(Boolean).join(': ')}`;

/** What a site needs to read its posts, this once. */
export function SiteKey({ siteKey, instead = false, onDone }: { siteKey: string; /** Of another. */ instead?: boolean; onDone: () => void }) {
  const { library } = useWorld();
  return (
    <div className="set-key" ref={showWhole}>
      <p>{t('The key is shown only once')}{instead && <><br />{t('The old one goes on until a day after the site has this one')}</>}</p>
      <Copied name={t('Address@link')} text={library.origin} />
      <Copied name={t('Key')} text={siteKey} />
      <div><Button kind="main" onClick={onDone}>{t('Done')}</Button></div>
    </div>
  );
}

const Icon = ({ src, name }: { src: string; name: string }) => {
  const [bad, setBad] = React.useState('');
  return src && src !== bad ? <img className="site-face" src={src} alt="" referrerPolicy="no-referrer" onError={() => setBad(src)} /> : <span className="site-letter" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>;
};

export function AddSite() {
  const world = useWorld();
  const { sync } = world;
  const [text, setText] = React.useState('');
  const [key, setKey] = React.useState('');
  const [takes, setTakes] = React.useState(true);
  const [step, setStep] = React.useState<string | null>(null);
  const [bad, setBad] = React.useState<string | null>(null);
  /** The one that reads its posts from here, with its key. */
  const [reads, setReads] = React.useState<{ space: string; key: string } | null>(null);
  /** It is there as soon as that is tried, and gone again when it comes to nothing. */
  const made = React.useRef<string | null>(null);
  const typed = text.trim();
  const url = /^\S+\.[^\s.]+$/u.test(typed) ? URL.parse(/^https?:\/\//iu.test(typed) ? typed : `https://${typed}`) : null;
  const repository = url && repositoryIn(url);
  const settled = useSettled(url && !repository ? url.href : '', TYPED_MS);
  const looked = useQuery({ ...ask.site(settled), enabled: settled !== '' });
  const found = settled && settled === url?.href ? looked.data : undefined;
  const looking = Boolean(url) && !repository && (settled !== url!.href || looked.isFetching);
  const feed = React.useMemo(() => (found?.feed ? readFeed(found.feed, found.address) : null), [found]);
  const whole = React.useMemo(() => feed && hasTexts(feed), [feed]);
  const count = whole?.posts.length ?? 0;
  const heard = found?.heard ?? null;
  const says = heard && 'says' in heard ? heard.says : null;
  const name = repository ?? (found?.name || url?.host.replace(/^www\./u, '') || '');

  const spaceNow = (fields: { name: string; address: string; zone?: string }) => {
    const { spaces } = sync;
    return sync.createSpace({ kind: 'site', ...fields, name: freeName(fields.name, spaces), order: Math.max(0, ...spaces.map(({ order }) => order)) + 1 });
  };
  const drop = () => { if (made.current) sync.remove('space', made.current); made.current = null; };
  const leave = () => { drop(); go(to.settings('site')); };

  const connect = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!url || step !== null) return;
    setStep('');
    setBad(null);
    try {
      let id: string;
      if (repository) {
        id = made.current ??= spaceNow({ name: repository.split('/')[1]!, address: '' });
        await untilSynced(world, PATIENCE_MS);
        await api.connectOutlet(id, { address: url.href, key, branch: '', generator: '', place: '', front: '' });
      } else {
        // What it says itself need not be set here too.
        const address = says?.address ? '' : (feed && patternOf(feed)) || `${found?.address ?? url.origin}/{slug}`;
        id = made.current ??= spaceNow({ name, address, zone: isDated(says?.address ?? address) && !says?.zone ? zoneHere() : '' });
        if (says) {
          await untilSynced(world, PATIENCE_MS);
          await api.hearSite(id, found!.address);
        }
        const space = sync.spaces.find((one) => one.id === id)!;
        if (takes && whole && count) {
          setStep(`0/${count}`);
          const { posts, skipped, numbered, away } = await bring(world, whole, found!.address, space, { fetchFiles: true, adopt: true, onStep: (done) => setStep(`${done}/${count}`) });
          say(sentence([
            t('Imported {n} post|Imported {n} posts', { n: posts }),
            ...(skipped.length ? [t('Skipped: {names}', { names: listed(skipped) })] : []),
            ...(numbered.length ? [t('New address: {names}', { names: listed(numbered) })] : []),
            ...(away ? [t('{n} file still at the old site|{n} files still at the old site', { n: away })] : []),
          ]));
        }
      }
      made.current = null;
      const siteKey = says ? await api.newSiteKey(id) : null;
      askAgain(ask.sites);
      if (siteKey) setReads({ space: id, key: siteKey }); else go(to.settings('site', id));
    } catch (error) {
      const said = error instanceof Refused && error.status === 400 ? error.data.error : null;
      if (typeof said === 'string') setBad(relay(said)); else failed();
      setStep(null);
    }
  };

  if (reads) return <Group name={name}><SiteKey siteKey={reads.key} onDone={() => go(to.settings('site', reads.space))} /></Group>;
  return (
    <Group name={t('Add site')}>
      <form className="site-new" onSubmit={(event) => void connect(event)}>
        <input
          type="text"
          inputMode="url"
          autoFocus
          autoComplete="off" data-1p-ignore=""
          autoCapitalize="off"
          spellCheck={false}
          aria-label={t('Address of the site')}
          placeholder={t('Address of the site or its repository')}
          value={text}
          disabled={step !== null}
          onChange={(event) => { drop(); setText(event.target.value); setBad(null); }}
        />
        {url && (
          <div className="set-row set-tall" role="status">
            {looking ? <span className="spinner" /> : <Icon src={found?.icon ?? ''} name={name} />}
            <span className="set-who">
              <b>{looking ? url.host : name}</b>
              <small>{repository ? t('Repository') : looking ? t('Reading') : found
                ? sentence([...(found.generator ? [found.generator] : []), ...(feed?.posts.length ? [t('{n} post|{n} posts', { n: feed.posts.length })] : [])]) || url.host
                : t('Nothing answers at this address')}</small>
            </span>
          </div>
        )}
        {repository && (
          <label className="set-row">
            <span>{t('Access token')}</span>
            <input className="field" type="password" autoComplete="new-password" value={key} disabled={step !== null} onChange={(event) => { setKey(event.target.value); setBad(null); }} />
          </label>
        )}
        {count > 0 && !repository && <SwitchRow name={t('Import {n} post|Import {n} posts', { n: count })} on={takes} onChange={setTakes} />}
        {heard && 'wrong' in heard && <p className="set-note set-wrong">{saidWrong(heard.wrong)}</p>}
        {bad && <p className="set-note set-wrong" role="alert">{bad}</p>}
        <div className="set-row site-end">
          <Button disabled={step !== null && !repository} onClick={leave}>{t('Cancel')}</Button>
          <Button kind="main" type="submit" disabled={!url || looking || step !== null || (Boolean(repository) && !key.trim())}>{step === null ? t('Connect@bucket') : step || t('Trying it')}</Button>
        </div>
      </form>
    </Group>
  );
}
