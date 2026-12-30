// The keys, to be taken for something else: one is pressed, and then the keys it is to have.

import * as React from 'react';

import { isInTwo, type KeyName, USUAL } from '#core/shared/keys.ts';
import { t } from '#core/shared/words.ts';
import { heldIn, keys, stepOf } from '#ui/keys.ts';
import { prefer, prefs, usePrefs } from '../prefs.ts';
import { changedKeys, isOwn, KEYS, PARTS, takeKeys, usualKeys, type Told } from '../shortcuts.ts';
import { Button, Group, Keys, SetRow } from '../ui/ui.tsx';
import { Restore } from './parts.tsx';

/** How long the second of two is waited for. */
const SECOND_MS = 1200;

/** Listens in place of everything else on the page, until there are keys or somebody thinks better of it. */
function Listening({ name, onDone }: { name: KeyName; onDone: () => void }) {
  const [down, setDown] = React.useState('');
  const said = React.useRef<HTMLSpanElement>(null);
  const done = React.useRef(onDone);
  React.useLayoutEffect(() => { done.current = onDone; });
  React.useEffect(() => {
    let first = '';
    let timer = 0;
    const take = (wanted: string) => { done.current(); takeKeys(name, wanted); };
    const press = (event: KeyboardEvent) => {
      // On to the next one, as anywhere else.
      if (event.key === 'Tab') { done.current(); return; }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (event.key === 'Escape') { done.current(); return; }
      const step = stepOf(event);
      if (!step) { if (!first) setDown(heldIn(event)); return; }
      window.clearTimeout(timer);
      if (first && /^[A-Z]$/u.test(step)) { take(`${first} ${step}`); return; }
      if (!isInTwo(name) || !/^[A-Z]$/u.test(step)) { take(step); return; }
      first = step;
      setDown(step);
      timer = window.setTimeout(() => take(step), SECOND_MS);
    };
    const up = (event: KeyboardEvent) => { if (!first) setDown(heldIn(event)); };
    const away = (event: Event) => { if (!(event.target instanceof Node && said.current?.closest('button')?.contains(event.target))) done.current(); };
    window.addEventListener('keydown', press, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('blur', away);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', press, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('blur', away);
    };
  }, [name]);
  return <span ref={said} role="status">{down ? <Keys of={down} /> : t('Press keys')}</span>;
}

function Row({ told, on, onTurn }: { told: Told; on: KeyName | null; onTurn: (name: KeyName | null) => void }) {
  const own = told.of.filter(isOwn);
  return (
    <SetRow name={told.label}>
      {own.some((name) => KEYS[name] !== USUAL[name]) && <Button icon="undo" label={t('Restore')} onClick={() => usualKeys(own)} />}
      {own.map((name) => (
        <button key={name} type="button" className="key-own" aria-label={`${told.label} ${keys(KEYS[name]) || t('None')}`} aria-pressed={on === name} onClick={() => onTurn(on === name ? null : name)}>
          {on === name ? <Listening name={name} onDone={() => onTurn(null)} /> : KEYS[name] ? <Keys of={KEYS[name]} /> : t('None')}
        </button>
      ))}
    </SetRow>
  );
}

export function Shortcuts() {
  usePrefs();
  const [on, setOn] = React.useState<KeyName | null>(null);
  return PARTS.map((part, index) => (
    <Group key={part.id} name={part.name} tail={!index && changedKeys().length > 0 && <Restore run={() => { const own = { keys: prefs().keys }; usualKeys(); return () => prefer(own); }} />}>
      {part.list.filter(({ of }) => of.some(isOwn)).map((told) => <Row key={told.label} told={told} on={on} onTurn={setOn} />)}
    </Group>
  ));
}
