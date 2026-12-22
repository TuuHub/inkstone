// Whoever is told when a post of a site is out: a chat, a newsletter, an automation.

import * as React from 'react';

import type { Space } from '../shared/model.ts';
import { relay, t } from '../shared/words.ts';
import { api, Refused, type Listener } from './api.ts';
import { Copied, Group, Line, SetRow as Row } from './parts.tsx';
import { showWhole } from './settings/parts.tsx';
import { Button, Menu, Pop, say, Unfold } from './ui/ui.tsx';

const failed = () => say(t('That did not work, try again'), { bad: true });

export function Notices({ space, listeners, onLinks }: { space: Space; listeners: Listener[]; onLinks: () => void }) {
  const [adding, setAdding] = React.useState(false);
  const [secret, setSecret] = React.useState<string | null>(null);
  const add = async (url: string) => {
    try {
      const made = await api.addListener(space.id, url);
      setSecret(made.secret);
      setAdding(false);
      onLinks();
    } catch (error) {
      if (error instanceof Refused && error.status === 400) say(error.message === 'inside' ? t('Only the owner can use this address') : t('It is there already'), { bad: true }); else failed();
    }
  };
  const test = ({ id }: Listener) => void api.testListener(space.id, id).then(({ trouble }) => { say(trouble ? relay(trouble) : t('It got there'), { bad: Boolean(trouble) }); onLinks(); }, failed);
  return (
    <Group name={t('Notifications')} tail={<Button icon="plus" onClick={() => setAdding(true)}>{t('Add address')}</Button>}>
      {!listeners.length && !adding && <p className="set-note">{t('None yet')}</p>}
      {listeners.map((listener) => (
        <Row key={listener.id} name={listener.name} icon={listener.chat ? 'comment' : 'globe'}>
          <span className={listener.trouble ? 'set-aside set-bad' : 'set-aside'}>{listener.trouble ? relay(listener.trouble) : ''}</span>
          <Pop label={listener.name} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
            {(close) => (
              <Menu
                onDone={close}
                items={[
                  { id: 'test', label: t('Send a test'), icon: 'out', run: () => test(listener) },
                  { id: 'gone', label: t('Delete'), icon: 'trash', danger: true, run: () => void api.dropListener(space.id, listener.id).then(onLinks, failed) },
                ]}
              />
            )}
          </Pop>
        </Row>
      ))}
      <Unfold open={adding}>
        <Row name={t('Address@link')} icon="link">
          <Line
            label={t('Address@link')}
            placeholder="https://"
            value=""
            autoFocus
            check={(text) => (!text || (/^https?:\/\//iu.test(text) && URL.canParse(text)) ? { good: text } : { bad: t('Not an address') })}
            onSave={(url) => void add(url)}
            onLeave={() => setAdding(false)}
          />
        </Row>
      </Unfold>
      <Unfold open={secret !== null}>
        <div className="set-key" ref={showWhole}>
          <p>{t('The key is shown only once')}</p>
          <Copied name={t('Key')} text={secret ?? ''} />
          <div><Button kind="main" onClick={() => setSecret(null)}>{t('Done')}</Button></div>
        </div>
      </Unfold>
    </Group>
  );
}
