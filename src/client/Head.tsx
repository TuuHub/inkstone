import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { leaveTo, type Place } from './route.ts';
import { useShell } from './shell.ts';
import { KEYS } from './shortcuts.ts';
import { Button, NARROW, useMedia } from './ui/ui.tsx';

/** The line above a page. `back`: on a phone, what this was opened from, by its name where there is room for one. */
export function Head({ sideOpen, back, backName, children }: { sideOpen: boolean; back?: Place | (() => void); backName?: string; children?: React.ReactNode }) {
  const { openSide, tabs } = useShell();
  return (
    <header className="head">
      {back ? <Button icon="left" label={t('Back')} onClick={() => (typeof back === 'function' ? back() : leaveTo(back))}>{backName}</Button> : !sideOpen && !tabs && <Button icon="sidebar" label={t('Open sidebar')} onClick={openSide} />}
      {children}
    </header>
  );
}

/** What closes the sidebar. Beside the page it is put away. On a phone it covers the page, and is closed. */
export function Hide({ onHide }: { onHide: () => void }) {
  const narrow = useMedia(NARROW);
  if (useShell().tabs) return null;
  return narrow
    ? <Button icon="close" label={t('Close')} onClick={onHide} />
    : <Button icon="sidebar" label={t('Hide sidebar')} shortcut={KEYS.side} onClick={onHide} />;
}
