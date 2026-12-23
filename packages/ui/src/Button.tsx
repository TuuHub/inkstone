import * as React from 'react';

import { Icon, type IconName } from './icons.tsx';
import { useTip } from './Tip.tsx';

export function Button({ icon, label, shortcut, kind = 'quiet', children, className = '', onPointerEnter, onPointerLeave, onPointerDown, ...rest }: {
  icon?: IconName;
  /** For a button that is only an icon: what it does, read out and on hover. */
  label?: string;
  /** Said beside the label: `⌘B`. */
  shortcut?: string;
  kind?: 'quiet' | 'plain' | 'main' | 'danger';
} & React.ButtonHTMLAttributes<HTMLButtonElement> & { ref?: React.Ref<HTMLButtonElement> }) {
  const { props, tip } = useTip(children ? undefined : label, shortcut);
  return (
    <>
      <button
        type="button"
        className={`button button-${kind} ${children ? '' : 'button-icon'} ${className}`}
        aria-label={label}
        onPointerEnter={(event) => { props.onPointerEnter?.(event); onPointerEnter?.(event); }}
        onPointerLeave={(event) => { props.onPointerLeave?.(); onPointerLeave?.(event); }}
        onPointerDown={(event) => { props.onPointerDown?.(); onPointerDown?.(event); }}
        {...rest}
      >
        {icon && <Icon name={icon} />}
        {children}
      </button>
      {tip}
    </>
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
