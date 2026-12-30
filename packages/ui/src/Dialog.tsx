import * as React from 'react';
import { createPortal } from 'react-dom';

import { Tint } from './Hang.tsx';
import { isNarrow, swallowTap } from './sheet.ts';

/** The browser's own dialog: it holds the focus and gives it back. */
export function Dialog({ onClose, className = '', label, children }: { onClose: () => void; className?: string; label: string; children: React.ReactNode }) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  // Before the element is gone: only a dialog that is still there gives the focus back.
  React.useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    // The first button would be next to press, and some browsers draw a ring around it. Only a question wants an answer at once, and that by a key.
    if (document.activeElement instanceof HTMLButtonElement && (!element.classList.contains('dialog-sure') || window.matchMedia('(pointer: coarse)').matches)) element.focus();
    return () => {
      element.close();
      // Safari, and Firefox now and then, forget on the way what was chosen in a text. Who draws the text knows, and can put it back.
      document.activeElement?.dispatchEvent(new Event('givenback', { bubbles: true }));
    };
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      tabIndex={-1}
      className={`dialog ${className}`}
      aria-label={label}
      // Also of a dialog that is opened from this one, React says it here: only its own is for it.
      onCancel={(event) => { if (event.target !== dialog.current) return; event.preventDefault(); onClose(); }}
      // The backdrop is the dialog's own box outside its content.
      onPointerDown={(event) => { if (event.target !== dialog.current) return; if (isNarrow() && event.pointerType !== 'mouse') swallowTap(); onClose(); }}
    >
      <Tint />
      <div className="dialog-in">{children}</div>
    </dialog>,
    document.body,
  );
}
