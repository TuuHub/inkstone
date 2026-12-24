import * as React from 'react';

import { moved, useMore } from './hooks.ts';
import { Icon } from './icons.tsx';
import { composing } from './keys.ts';
import { Keys } from './Tip.tsx';

export interface Choice {
  id: string;
  label: string;
  hint?: string;
  keys?: string;
  icon?: React.ReactNode;
  checked?: boolean;
  /** Starts a new part of the list, under this name. */
  group?: string;
}

/** A field that searches a list: arrows move, Enter takes, the pointer does both. */
export function Picker({ choices, query, onQuery, onPick, placeholder, note, onBack }: {
  choices: Choice[];
  query: string;
  onQuery: (query: string) => void;
  onPick: (id: string) => void;
  placeholder: string;
  note?: string | null;
  onBack?: () => void;
}) {
  const [active, setActive] = React.useState(0);
  const input = React.useRef<HTMLInputElement>(null);
  const list = React.useRef<HTMLUListElement>(null);
  const listId = React.useId();
  useMore(list, choices.length > 0);
  React.useEffect(() => input.current?.focus({ preventScroll: true }), []);
  React.useEffect(() => setActive(0), [query]);
  const at = Math.min(active, choices.length - 1);
  React.useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  return (
    <div className="picker">
      <input
        ref={input}
        value={query}
        placeholder={placeholder}
        aria-label={placeholder}
        role="combobox"
        aria-expanded={choices.length > 0}
        aria-controls={listId}
        aria-activedescendant={choices.length ? `${listId}-${at}` : undefined}
        spellCheck={false}
        autoComplete="off" data-1p-ignore=""
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (composing(event)) return;
          if (event.key === 'Backspace' && !query && onBack) onBack();
          else if (!choices.length) return;
          else if (event.key === 'ArrowDown') setActive((at + 1) % choices.length);
          else if (event.key === 'ArrowUp') setActive((at - 1 + choices.length) % choices.length);
          else if (event.key === 'Enter') onPick(choices[at]!.id);
          else return;
          event.preventDefault();
        }}
      />
      {note && <p className="picker-note" role="status">{note}</p>}
      {choices.length > 0 && (
        <ul ref={list} id={listId} role="listbox" aria-label={placeholder}>
          {choices.map((choice, index) => (
            <React.Fragment key={choice.id}>
              {choice.group && choice.group !== choices[index - 1]?.group && <li role="presentation" className="picker-group">{choice.group}</li>}
              <li
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === at}
                className="row"
                // Not enter: a list that opens under a resting mouse keeps its own highlight.
                onPointerMove={(event) => { if (moved(event)) setActive(index); }}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onPick(choice.id)}
              >
                {choice.icon}
                <span className="row-label">{choice.label}</span>
                {choice.hint && <span className="row-hint">{choice.hint}</span>}
                {choice.keys && <Keys of={choice.keys} />}
                {choice.checked && <Icon name="check" />}
              </li>
            </React.Fragment>
          ))}
        </ul>
      )}
    </div>
  );
}
