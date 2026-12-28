// Where the writing is by now: with the server, in this browser, or nowhere safe.

import * as React from 'react';

import { bodyId, inLang } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { save } from './actions.ts';
import { Icon, type IconName } from '#ui/icons.tsx';
import { useAlarm, useKeptAt, useOffline, useStatus, useWorld } from './library.tsx';
import { useRoute } from './route.ts';
import type { Kept } from './sync/sync.ts';
import { openSetting } from './settings.ts';
import { offline } from './sync/offline.ts';
import { KEYS } from './shortcuts.ts';
import { TROUBLE } from './trouble.ts';
import { agoNow, Button, Menu, Pop, Since, tip } from './ui/ui.tsx';

const SAID: Record<Kept, { word: string; icon: IconName }> = {
  saving: { word: t('Saving'), icon: 'cloud' },
  saved: { word: t('Saved@kept'), icon: 'cloud-check' },
  offline: { word: t('Offline'), icon: 'cloud-off' },
  here: { word: t('Offline, saved here'), icon: 'cloud-off' },
  stuck: { word: t('Only saved here'), icon: 'warn' },
  unkept: { word: t('Not saved'), icon: 'warn' },
};

export const toldOf = (kept: Kept): string => (kept === 'stuck' || kept === 'unkept' ? TROUBLE[kept]() : {
  saving: t('Saving to the server'),
  saved: t('Saved to the server'),
  offline: t('New writing is saved here and synced once online'),
  here: t('Saved in this browser, synced once online'),
}[kept]);

/** Between two letters all is saved again. It is said once the writer rests. */
const REST_MS = 700;

/** Never says more than is so: `saving` shows at once, what is better news than that a little later. */
function useSaid(): Kept {
  const kept = useKeptAt();
  const off = useStatus() === 'offline';
  const long = useOffline();
  const now: Kept = off && !long ? (kept === 'here' ? 'saving' : kept === 'offline' ? 'saved' : kept) : kept;
  const [said, setSaid] = React.useState(now);
  const rests = said === 'saving' && (now === 'saved' || now === 'here');
  React.useEffect(() => {
    if (!rests) { setSaid(now); return undefined; }
    const timer = window.setTimeout(() => setSaid(now), REST_MS);
    return () => window.clearTimeout(timer);
  }, [now, rests]);
  return rests ? said : now;
}

/** A line that takes this long is worth a word on where the writing is meanwhile. */
const LONG_MS = 2000;
function useLong(is: boolean): boolean {
  const [long, setLong] = React.useState(false);
  React.useEffect(() => {
    if (!is) { setLong(false); return undefined; }
    const timer = window.setTimeout(() => setLong(true), LONG_MS);
    return () => window.clearTimeout(timer);
  }, [is]);
  return is && long;
}

/** Where it is, and since when the server has it. */
function Told({ said, at }: { said: Kept; at: string }) {
  const { sync } = useWorld();
  const isHere = React.useSyncExternalStore(sync.subscribe, () => sync.isHere);
  const long = useLong(said === 'saving');
  if (said === 'saved') return <p><span>{toldOf(said)}</span>{at && <Since at={at} />}</p>;
  return (
    <>
      <p>{long && isHere ? t('Saved in this browser, saving to the server') : toldOf(said)}</p>
      {(said !== 'saving' || long) && <p className="kept-last">{at ? <><span>{t('Last synced')}</span><Since at={at} /></> : t('Not on the server yet')}</p>}
    </>
  );
}

export function KeptAt({ post, onHistory }: { post: string; onHistory: () => void }) {
  const { sync } = useWorld();
  const said = useSaid();
  const at = React.useSyncExternalStore(sync.subscribe, () => sync.savedAt(post));
  /** Said as of when the pointer came. */
  const [hint, setHint] = React.useState<string>();
  const { word, icon } = SAID[said];
  return (
    <Pop label={t('Save status')} placement="bottom-start" className="kept-told" button={(props) => (
      <button type="button" className="button kept" data-at={said} aria-label={word} onPointerEnter={() => setHint(agoNow(at))} {...(said === 'saved' && at ? tip(t('Saved {when}', { when: hint ?? agoNow(at) })) : {})} {...props}>
        <span key={said}><Icon name={icon} /><span className="kept-word">{word.split(/(?=[,，])/u).map((part) => <span key={part}>{part}</span>)}</span></span>
      </button>
    )}>
      {(close) => (
        <>
          <Told said={said} at={at} />
          <Menu onDone={close} items={[{ id: 'history', label: t('Version history'), icon: 'clock', keys: KEYS.history, run: onHistory }, { id: 'offline', label: t('Offline mode'), icon: 'cloud-off', checked: offline().on, run: () => openSetting({ section: 'write', row: t('Offline mode') }) }]} />
        </>
      )}
    </Pop>
  );
}

/** On every page, since what was not saved may have been written on another. */
export function Alarm() {
  const alarm = useAlarm();
  const route = useRoute();
  const { sync, asMarkdown } = useWorld();
  if (!alarm) return null;
  const post = route.page === 'post' ? sync.posts.find(({ id }) => id === route.id) : undefined;
  const lang = route.page === 'post' ? route.lang ?? post?.lang : undefined;
  const asFile = async () => {
    const title = inLang(post!, 'title', lang!).trim() || t('Untitled');
    const text = await sync.glance(bodyId(post!, lang!), asMarkdown);
    save(new Blob([`# ${title}\n\n${text}\n`], { type: 'text/markdown' }), `${title.replace(/[\\/:*?"<>|]/gu, '-')}.md`);
  };
  return (
    <div className="alarm" role="alert">
      <div>
        <Icon name="warn" />
        <p>{TROUBLE[alarm]()}</p>
        {alarm === 'unkept' && post && <Button onClick={() => void asFile()}>{t('Save as file')}</Button>}
      </div>
    </div>
  );
}
