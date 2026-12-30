// A site somebody has already, by its address: it is asked what it calls itself
// and which posts it has. One that is built from files goes by its repository.

import { queryOptions, useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { isDated } from '#core/shared/model.ts';
import { freeName } from '#core/shared/spaces.ts';
import { listed, relay, sentence, t } from '#core/shared/words.ts';
import { answers, ask, askAgain, useSettled } from '../answers.ts';
import { api, Refused, type SaysWrong } from '../api.ts';
import { useWorld } from '../library.tsx';
import { hasTexts, patternOf, readFeed, readOn } from '#import/feed.ts';
import type { Shelf } from '#import/shelf.ts';
import { Copied, Group } from '../parts.tsx';
import { go, to } from '../route.ts';
import { Button, say, SwitchRow } from '../ui/ui.tsx';
import { bring, untilSynced } from './bring.ts';
import { failed, showWhole, zoneHere } from './parts.tsx';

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

/** The posts of its feed to the last page, one after the other. A site that is asked too often gets a moment. */
const wholeFeed = (feed: Shelf | null, next: string | null, home: string) => queryOptions({
  queryKey: ['feed', next], staleTime: Infinity, structuralSharing: false,
  queryFn: ({ signal }) => readOn(feed!, next, home, async (address) => {
    for (let n = 1; ; n += 1) {
      try { return await api.feedAt(address, signal); } catch (error) {
        if (n === 3 || signal.aborted) throw error;
        await new Promise((resolve) => { setTimeout(resolve, 1000 * 2 ** n); });
      }
    }
  }),
});

/** What a site needs to read its posts, this once. */
export function SiteKey({ siteKey, instead = false, onDone }: { siteKey: string; /** Of another. */ instead?: boolean; onDone: () => void }) {
  const { library } = useWorld();
  return (
    <div className="set-key" ref={showWhole}>
      <p>{t('Shown only once')}{instead && <><br />{t('The old key works until a day after the site uses this one')}</>}</p>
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
  const { sync, library: { demo } } = world;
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
  // A demo asks no address a visitor names, so a repository would come to nothing.
  const repository = url && !demo ? repositoryIn(url) : null;
  const settled = useSettled(url && !repository ? url.href : '', TYPED_MS);
  const looked = useQuery({ ...ask.site(settled), enabled: settled !== '' });
  const found = settled && settled === url?.href ? looked.data : undefined;
  const looking = Boolean(url) && !repository && (settled !== url!.href || looked.isFetching);
  const feed = React.useMemo(() => (found?.feed ? readFeed(found.feed, found.address) : null), [found]);
  const next = (feed && found?.next) || null;
  const rest = wholeFeed(feed, next, found?.address ?? '');
  const read = useQuery({ ...rest, enabled: next !== null });
  const counting = next !== null && read.isPending;
  const all = next === null ? feed : read.data?.shelf ?? null;
  const count = React.useMemo(() => (all ? hasTexts(all).posts.length : 0), [all]);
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
        await api.connectOutlet(id, { host: 'repository', address: url.href, key, branch: '', generator: '', place: '', front: '' });
      } else {
        // What it says itself need not be set here too.
        const address = says?.address ? '' : (feed && patternOf(feed)) || `${found?.address ?? url.origin}/{slug}`;
        id = made.current ??= spaceNow({ name, address, zone: isDated(says?.address ?? address) && !says?.zone ? zoneHere() : '' });
        if (says) {
          await untilSynced(world, PATIENCE_MS);
          await api.hearSite(id, found!.address);
        }
        const space = sync.spaces.find((one) => one.id === id)!;
        // Whoever does not wait for the count gets all of them the same.
        const whole = takes && feed && hasTexts(next === null ? feed : (await answers.ensureQueryData(rest)).shelf);
        if (whole && whole.posts.length) {
          const onStep = (done: number) => setStep(`${done}/${whole.posts.length}`);
          onStep(0);
          const { posts, skipped, numbered, away, full } = await bring(world, whole, found!.address, space, { fetchFiles: true, adopt: true, onStep });
          say(sentence([
            t('Imported {n} post|Imported {n} posts', { n: posts }),
            ...(skipped.length ? [t('Skipped: {names}', { names: listed(skipped) })] : []),
            ...(numbered.length ? [t('New address: {names}', { names: listed(numbered) })] : []),
            ...(away ? [t('{n} file still at the old site|{n} files still at the old site', { n: away })] : []),
            ...(full ? [t('Storage full')] : []),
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
        {demo && !found && !looking ? (
          <button type="button" className="set-row set-tall" onClick={(event) => { event.currentTarget.form!.querySelector('input')!.focus(); setText(demo.site); }}>
            <Icon src="" name={demo.site} />
            <span className="set-who"><b>{demo.site}</b><small>{t('The demo can only connect to this blog')}</small></span>
          </button>
        ) : url && (
          <div className="set-row set-tall" role="status">
            {looking ? <span className="spinner" /> : <Icon src={found?.icon ?? ''} name={name} />}
            <span className="set-who">
              <b>{looking ? url.host : name}</b>
              <small>{repository ? t('Repository') : looking ? t('Reading') : found
                ? sentence([...(found.generator ? [found.generator] : []), ...(counting ? [t('Counting posts')] : all?.posts.length ? [t('{n} post|{n} posts', { n: all.posts.length })] : [])]) || url.host
                : t('No answer from this address')}</small>
            </span>
          </div>
        )}
        {repository && (
          <label className="set-row">
            <span>{t('Access token')}</span>
            <input className="field" type="password" autoComplete="new-password" value={key} disabled={step !== null} onChange={(event) => { setKey(event.target.value); setBad(null); }} />
          </label>
        )}
        {(count > 0 || counting) && !repository && <SwitchRow name={counting ? t('Import posts') : t('Import {n} post|Import {n} posts', { n: count })} on={takes} onChange={setTakes} />}
        {read.data && !read.data.all && next !== null && <p className="set-note">{t('The site stopped answering, older posts may be missing')}</p>}
        {heard && 'wrong' in heard && <p className="set-note set-wrong">{saidWrong(heard.wrong)}</p>}
        {bad && <p className="set-note set-wrong" role="alert">{bad}</p>}
        <div className="set-row site-end">
          <Button disabled={step !== null && !repository} onClick={leave}>{t('Cancel')}</Button>
          <Button kind="main" type="submit" disabled={!url || looking || step !== null || (Boolean(repository) && !key.trim())}>{step === null ? t('Connect@bucket') : step || t('Testing')}</Button>
        </div>
      </form>
    </Group>
  );
}
