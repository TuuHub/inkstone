// Picks an emoji to mark something with.

import { Button } from './Button.tsx';
import { composing } from './keys.ts';
import { words } from './words.ts';

/** The last thing in a line that is an emoji on its own, or nothing. */
const lastOf = (text: string) => [...new Intl.Segmenter().segment(text.trim())].at(-1)?.segment ?? '';

export function Emojis({ of, value, onPick, onDone }: { of: readonly string[]; value: string; /** Nothing takes it away. */ onPick: (emoji: string) => void; onDone: () => void }) {
  return (
    <>
      <div className="emojis" role="group" aria-label={words.icon}>
        {of.map((one) => <button key={one} type="button" aria-pressed={one === value} onClick={() => { onPick(one); onDone(); }}>{one}</button>)}
      </div>
      <div className="emoji-own">
        <input
          className="field"
          placeholder={words.emoji}
          aria-label={words.emoji}
          onChange={(event) => {
            const own = lastOf(event.target.value);
            if (own && !(event.nativeEvent as InputEvent).isComposing) onPick(own);
          }}
          onKeyDown={(event) => { if (event.key === 'Enter' && !composing(event)) onDone(); }}
        />
        {value && <Button onClick={() => { onPick(''); onDone(); }}>{words.none}</Button>}
      </div>
    </>
  );
}
