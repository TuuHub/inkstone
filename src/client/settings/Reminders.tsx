// What somebody is reminded of while Inkstone is shut, and where.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { REMINDS, type Remind } from '#core/shared/prefs.ts';
import { relay, t } from '#core/shared/words.ts';
import { ask, askAgain } from '../answers.ts';
import { api, Refused, type Way } from '../api.ts';
import { useWorld } from '../library.tsx';
import { Copied, Group, Line, NoAnswer, SetRow as Row } from '../parts.tsx';
import { prefer, usePrefs } from '../prefs.ts';
import { canPush, forgetHere, isSubscribed, remindHere, wantsHome, whence } from '../reminders.ts';
import { sure } from '#ui/Over.tsx';
import { Button, Menu, Pop, say, SwitchRow, Unfold } from '../ui/ui.tsx';
import { failed, showWhole } from './parts.tsx';

const MOVES = /iPhone|iPad|Android/u;
const HERE = MOVES.test(navigator.userAgent) ? 'phone' : 'screen';
const NAMES = { bark: 'Bark', hook: 'Webhook' } as const;
const ICONS = { push: 'screen', bark: 'bell', hook: 'link' } as const;
/** A browser goes by what it runs on, and beside that is which one it is. */
const saidOf = ({ kind, name, aside, here }: Way): [string, string] => {
  // A server of their own is what tells one Bark from another.
  if (kind !== 'push') return [aside || name, ''];
  const [browser = '', on = ''] = name.split(' · ');
  return [on || browser || t('Browser'), here ? t('This device') : on && browser];
};
const iconOf = ({ kind, name }: Way) => (kind === 'push' && MOVES.test(name) ? 'phone' : ICONS[kind]);
const WHY: Record<string, string> = {
  demo: t('The demo sends no reminders'), inside: t('Only the owner can use this address'), there: t('Already added'), many: t('Limit reached'), url: t('Invalid address'),
};
const refused = (error: unknown) => {
  const why = error instanceof Refused ? WHY[error.message] : undefined;
  if (why) say(why, { bad: true }); else failed();
};

export function Reminders() {
  const { owner } = useWorld().library;
  const asked = useQuery(ask.reminders);
  const { remind, remindJoin } = usePrefs();
  const turn = (what: Remind, on: boolean) => prefer({ remind: REMINDS.filter((one) => (one === what ? on : remind.includes(one))) });
  const [adding, setAdding] = React.useState<'bark' | 'hook' | null>(null);
  /** Stays while its row closes. */
  const [kind, setKind] = React.useState<'bark' | 'hook'>('bark');
  const [secret, setSecret] = React.useState<string | null>(null);
  const load = () => askAgain(ask.reminders);
  const ways = asked.data?.ways ?? [];
  const here = ways.find((way) => way.here);
  // It may have been taken back in the browser itself.
  const [still, setStill] = React.useState(true);
  React.useEffect(() => { void isSubscribed().then(setStill, () => setStill(false)); }, [here?.id]);

  const open = (next: 'bark' | 'hook') => { setKind(next); setAdding(next); };
  const addHere = () => {
    if (wantsHome()) { say(t('Add to Home Screen first')); return; }
    void remindHere(asked.data?.key ?? '').then((made) => {
      if (typeof made === 'string') { say(made === 'blocked' ? t('Notifications blocked') : t('Push service unreachable'), { bad: true }); return; }
      setStill(true);
      load();
    }, refused);
  };
  const add = async (address: string) => {
    try {
      const made = await api.addWay({ kind, address, ...whence() });
      setSecret(made.secret ?? null);
      setAdding(null);
      load();
    } catch (error) { refused(error); }
  };
  const test = ({ id }: Way) => void api.testWay(id).then(({ trouble }) => { say(trouble ? relay(trouble) : t('Delivered'), { bad: Boolean(trouble) }); load(); }, failed);
  const drop = async (way: Way) => {
    if (!await sure(t('Delete “{name}”?', { name: saidOf(way)[0] }), t('Delete'))) return;
    if (way.here) await forgetHere().catch(() => undefined);
    await api.dropWay(way.id).then(load, failed);
  };

  const line = (
    <Line
      key={kind}
      label={t('Address@link')}
      placeholder={kind === 'bark' ? 'https://api.day.app/…' : 'https://'}
      value=""
      autoFocus
      check={(text) => (!text || (/^https?:\/\//iu.test(text) && URL.canParse(text)) ? { good: text } : { bad: t('Invalid address') })}
      onSave={(address) => void add(address)}
      onLeave={() => setAdding(null)}
    />
  );
  const none = asked.data && !ways.length;
  const offersHere = asked.data && (canPush() || wantsHome()) && !(here && still);
  return (
    <>
      <NoAnswer to={asked} />
      <Group
        name={t('Channels')}
        tail={asked.data && !none && (
          <Pop label={t('Add')} placement="bottom-end" button={(props) => <Button icon="plus" {...props}>{t('Add')}</Button>}>
            {(close) => (
              <Menu
                onDone={close}
                items={[
                  ...(offersHere ? [{ id: 'here', label: t('This browser'), icon: HERE as 'phone' | 'screen', run: addHere }] : []),
                  { id: 'bark', label: NAMES.bark, icon: 'bell', run: () => open('bark') },
                  { id: 'hook', label: NAMES.hook, icon: 'link', run: () => open('hook') },
                ]}
              />
            )}
          </Pop>
        )}
      >
        {none && (
          <>
            {offersHere && <Row name={t('This browser')} icon={HERE}><Button kind="plain" onClick={addHere}>{t('Turn on')}</Button></Row>}
            {(['bark', 'hook'] as const).map((one) => (
              <Row key={one} name={NAMES[one]} icon={ICONS[one]}>
                {adding === one ? line : <Button kind="plain" aria-label={`${t('Add')} ${NAMES[one]}`} onClick={() => open(one)}>{t('Add')}</Button>}
              </Row>
            ))}
          </>
        )}
        {ways.map((way) => {
          const [name, aside] = saidOf(way);
          const off = way.here && !still;
          const trouble = off ? t('Blocked') : way.trouble && relay(way.trouble);
          return (
            <Row key={way.id} name={name} icon={iconOf(way)}>
              <span className={trouble ? 'set-aside set-bad' : 'set-aside'} data-whole>{trouble || aside}</span>
              <Pop label={name} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
                {(close) => (
                  <Menu
                    onDone={close}
                    items={[
                      { id: 'test', label: t('Send test'), icon: 'send', run: () => test(way) },
                      { id: 'gone', label: t('Delete'), icon: 'trash', danger: true, run: () => void drop(way) },
                    ]}
                  />
                )}
              </Pop>
            </Row>
          );
        })}
        <Unfold open={!none && adding !== null}>
          <Row name={NAMES[kind]} icon={ICONS[kind]}>
            {line}
          </Row>
        </Unfold>
        <Unfold open={secret !== null}>
          <div className="set-key" ref={showWhole}>
            <p>{t('Shown only once')}</p>
            <Copied name={t('Key')} text={secret ?? ''} />
            <div><Button kind="main" onClick={() => setSecret(null)}>{t('Done')}</Button></div>
          </div>
        </Unfold>
      </Group>
      <Group name={t('Events')}>
        <SwitchRow name={t('Drafts due')} icon="calendar" on={remind.includes('due')} onChange={(on) => turn('due', on)} />
        <SwitchRow name={t('New comments')} icon="comment" on={remind.includes('comments')} onChange={(on) => turn('comments', on)} />
        {owner && <SwitchRow name={t('Requests to join')} icon="people" on={remindJoin} onChange={(on) => prefer({ remindJoin: on })} />}
        <SwitchRow name={t('Agent requests')} icon="bot" on={remind.includes('agents')} onChange={(on) => turn('agents', on)} />
      </Group>
    </>
  );
}
