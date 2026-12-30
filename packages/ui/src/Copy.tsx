// A button that copies, and says itself that it did. A line at the bottom of the page is
// missed by whoever looks at the button, and lies in the dark under a dialog.

import * as React from 'react';

import { Button } from './Button.tsx';
import { Icon, type IconName } from './icons.tsx';
import { say } from './Notes.tsx';
import { words } from './words.ts';

const SHOWN_MS = 2000;

/** With `children` they give way to “Copied” and the button keeps its width; without, only its sign changes. */
export function CopyButton({ text, icon = 'copy', children, ...rest }: { text: string | (() => string | Promise<string>); /** `null` for words alone. */ icon?: IconName | null } & Omit<React.ComponentProps<typeof Button>, 'icon' | 'onClick'>) {
  const [went, setWent] = React.useState<{ well: boolean; at: number } | null>(null);
  React.useEffect(() => {
    if (!went) return undefined;
    // Pressed once more, it is another object, and the time begins again.
    const timer = window.setTimeout(() => setWent(null), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [went]);
  const copy = async () => {
    try {
      const value = typeof text === 'string' ? text : text();
      await navigator.clipboard.writeText(typeof value === 'string' ? value : await value);
      setWent({ well: true, at: performance.now() });
    } catch {
      setWent({ well: false, at: performance.now() });
      say(words.failed, { bad: true });
    }
  };
  const sign = went && !went.well ? 'warn' : went && !children ? 'check' : icon;
  return (
    <>
      {/* Before the button, which may have to be the last of its row. Drawn anew for each copy, so that the second is read out too. */}
      <span className="unseen copy-said" role="status">{went && <span key={went.at}>{went.well ? words.copied : words.failed}</span>}</span>
      <Button {...rest} icon={children ? undefined : sign ?? undefined} data-copied={went?.well || undefined} onClick={() => void copy()}>
        {children && <span className="copy-words"><span>{sign && <Icon name={sign} />}{children}</span><span aria-hidden="true">{icon && <Icon name="check" />}{words.copied}</span></span>}
      </Button>
    </>
  );
}
