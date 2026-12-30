import * as React from 'react';

import { Icon, type IconName } from './icons.tsx';
import { isMac } from './keys.ts';
import { Keys, tip } from './Tip.tsx';

const named = (shortcut: string) => shortcut.replace('⌘', isMac ? 'Meta+' : 'Control+').replace('⇧', 'Shift+').replace('⌥', 'Alt+').replace('↵', 'Enter');

export function Button({ icon, label, shortcut, asKeys, kind = 'quiet', children, className = '', ...rest }: {
  icon?: IconName;
  /** For a button that is only an icon: what it does, read out and on hover. */
  label?: string;
  /** Said beside the label: `⌘B`. */
  shortcut?: string;
  /** For a button with words: whether its keys stand in their place just now, as `useSends` says. It keeps its width and its name. */
  asKeys?: boolean;
  kind?: 'quiet' | 'plain' | 'main' | 'danger';
} & React.ButtonHTMLAttributes<HTMLButtonElement> & { ref?: React.Ref<HTMLButtonElement> }) {
  return (
    <button type="button" className={`button button-${kind} ${!children ? 'button-icon' : icon ? 'button-led' : ''} ${className}`} aria-label={label} aria-keyshortcuts={asKeys === undefined || !shortcut ? undefined : named(shortcut)} data-as-keys={(asKeys && !rest.disabled) || undefined} {...tip(children ? undefined : label, shortcut)} {...rest}>
      {asKeys === undefined || !shortcut ? <>{icon && <Icon name={icon} />}{children}</> : (
        <>
          <span className="button-words">{icon && <Icon name={icon} />}{children}</span>
          <span className="button-keys" aria-hidden="true"><Keys of={shortcut} /></span>
        </>
      )}
    </button>
  );
}

/**
 * Safari gives a button no focus when it is clicked, and then whatever it opens
 * has nothing to give it back to. Here it is given, unless somebody is writing:
 * the buttons above a text leave the caret where it is.
 */
export function focusPressed(): void {
  document.addEventListener('click', ({ target }) => {
    const pressed = target instanceof Element ? target.closest<HTMLElement>('button, a[href], summary') : null;
    const at = document.activeElement;
    if (pressed && at !== pressed && (!at || at.contains(pressed)) && !at?.closest('[contenteditable="true"]')) pressed.focus({ preventScroll: true });
  }, true);
}
