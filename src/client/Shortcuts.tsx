// The guide to the keys: beside the page and not over it, so that they can be
// tried while it is open. What fits the page comes first.

import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { go, to } from './route.ts';
import { KEYS, keysOf, PARTS, useFirst, type Part } from './shortcuts.ts';
import { Button, composing, Keys, useMore } from './ui/ui.tsx';

let open = false;
const listeners = new Set<() => void>();
const set = (next: boolean) => { open = next; for (const listener of listeners) listener(); };
export const openShortcuts = (): void => set(true);
export const turnShortcuts = (): void => set(!open);
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };
export const closeShortcuts = (): void => { if (open) set(false); };
export const useShortcutsOpen = (): boolean => React.useSyncExternalStore(subscribe, () => open);

/** Escape closes what stands beside the page, before the page hears it and goes back. */
export function useEscape(panel: React.RefObject<HTMLElement | null>, close: () => void): void {
  React.useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || document.querySelector('dialog[open], .hang')) return;
      const { target } = event;
      if (!(target instanceof Node && panel.current?.contains(target)) && target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea'))) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    document.addEventListener('keydown', escape, true);
    return () => document.removeEventListener('keydown', escape, true);
  }, [panel, close]);
}

export function Guide({ of }: { of: Part['id'] }) {
  return useShortcutsOpen() ? <Open of={of} /> : null;
}

function Open({ of }: { of: Part['id'] }) {
  const [query, setQuery] = React.useState('');
  const input = React.useRef<HTMLInputElement>(null);
  const list = React.useRef<HTMLDivElement>(null);
  const panel = React.useRef<HTMLElement>(null);
  const back = React.useRef(document.activeElement);
  useMore(list);
  const close = React.useCallback(() => {
    set(false);
    if (back.current instanceof HTMLElement && back.current.isConnected) back.current.focus({ preventScroll: true });
  }, []);
  React.useEffect(() => input.current?.focus({ preventScroll: true }), []);
  useEscape(panel, close);
  React.useEffect(() => { list.current?.scrollTo({ top: 0 }); }, [query, of]);

  const words = query.trim().toLowerCase();
  const parts = PARTS.toSorted((a, b) => Number(b.id === of) - Number(a.id === of))
    .map((part) => ({ ...part, list: part.list.filter(({ label, words: more }) => !words || `${part.name} ${label} ${more}`.toLowerCase().includes(words)) }))
    .filter((part) => part.list.length);
  return (
    <aside ref={panel} className="guide" role="dialog" aria-label={t('Shortcuts')}>
      <div className="guide-top">
        <h2>{t('Shortcuts')}</h2>
        <Keys of={KEYS.guide} />
        <Button icon="gear" label={t('Change shortcuts')} onClick={() => { close(); go(to.settings('keys')); }} />
        <Button icon="close" label={t('Close')} shortcut={KEYS.back} onClick={close} />
      </div>
      <label className="guide-find">
        <Icon name="search" />
        <input ref={input} value={query} placeholder={t('Search')} aria-label={t('Search')} spellCheck={false} autoComplete="off" data-1p-ignore="" onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !composing(event)) event.preventDefault(); }} />
      </label>
      <div ref={list} className="guide-list" tabIndex={-1}>
        {parts.map((part) => (
          <section key={part.id}>
            <h3>{part.name}</h3>
            <dl>
              {part.list.map((told) => <div key={told.label}><dt>{told.label}</dt><dd>{keysOf(told).map((of_) => <Keys key={of_} of={of_} />)}</dd></div>)}
            </dl>
          </section>
        ))}
        {!parts.length && <p>{t('No results')}</p>}
      </div>
    </aside>
  );
}

/** After the first key of two: where the second one leads. */
export function Awaited() {
  const first = useFirst();
  if (!first) return null;
  const next = PARTS.flatMap(({ list }) => list).flatMap((told) => keysOf(told).filter((of) => of.startsWith(`${first} `)).map((of) => ({ label: told.label, key: of.slice(2) })));
  return <div className="awaited" role="status"><Keys of={first} />{next.map(({ label, key }) => <span key={key}><Keys of={key} />{label}</span>)}</div>;
}
