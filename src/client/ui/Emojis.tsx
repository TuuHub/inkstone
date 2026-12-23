// Picks an emoji to mark something with.

import { t } from '#core/shared/words.ts';
import { Button, composing } from './ui.tsx';

/** The last thing in a line that is an emoji on its own, or nothing. */
const lastOf = (text: string) => [...new Intl.Segmenter().segment(text.trim())].at(-1)?.segment ?? '';

export function Emojis({ of, value, onPick, onDone }: { of: readonly string[]; value: string; /** Nothing takes it away. */ onPick: (emoji: string) => void; onDone: () => void }) {
  return (
    <>
      <div className="emojis" role="group" aria-label={t('Icon')}>
        {of.map((one) => <button key={one} type="button" aria-pressed={one === value} onClick={() => { onPick(one); onDone(); }}>{one}</button>)}
      </div>
      <div className="emoji-own">
        <input
          className="field"
          placeholder={t('Another emoji')}
          aria-label={t('Another emoji')}
          onChange={(event) => {
            const own = lastOf(event.target.value);
            if (own && !(event.nativeEvent as InputEvent).isComposing) onPick(own);
          }}
          onKeyDown={(event) => { if (event.key === 'Enter' && !composing(event)) onDone(); }}
        />
        {value && <Button onClick={() => { onPick(''); onDone(); }}>{t('None')}</Button>}
      </div>
    </>
  );
}
