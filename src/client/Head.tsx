import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { leavePost, type Place } from './route.ts';
import { useShell } from './shell.ts';
import { Button } from './ui/ui.tsx';

/** The line above a page. `back`: on a phone, the list this was opened from. */
export function Head({ sideOpen, back, children }: { sideOpen: boolean; back?: Place; children: React.ReactNode }) {
  const { openSide } = useShell();
  return (
    <header className="head">
      {back ? <Button icon="left" label={t('Back')} onClick={() => leavePost(back)} /> : !sideOpen && <Button icon="sidebar" label={t('Open sidebar')} onClick={openSide} />}
      {children}
    </header>
  );
}
