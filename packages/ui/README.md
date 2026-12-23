# inkstone-ui

What Inkstone looks like, for the app and for any page that wants to look the same. It is being taken out of the app step by step and is not on npm yet. The measures are in `src/tokens.css`, the parts beside it, for React. How the parts look is still in the app's `styles.css`, and comes over as each is drawn with the tokens.

`bun run gallery` in the root of the repository shows every measure and part on one page, in light and dark and three sizes of letters.

## Five rules

1. **Say a value once.** Colours, room, corners, letters, shadows, layers and time are in `tokens.css`. A part takes them by name.
2. **Room goes in steps of 4.** 2px is only for inside a control.
3. **Corners inside corners.** What lies inside is less round, by just the room between them. Put `.nest` on what holds the others, set `--round` and `--pad`, and the rest is worked out.
4. **One part for every screen.** A menu hangs on its button on a desk and comes up from below on a phone. What can be pressed on a phone is at least `--size-touch` high.
5. **Look for a part before drawing one.** When none fits, add it here first.

## Words

The parts say a few words by themselves, in English. In another language, say them once before anything is drawn:

```ts
import { speak } from 'inkstone-ui';

speak({ cancel: 'Annuler', none: 'Aucune' });
```

## Colours of your own

The names stay, the values can be others:

```css
@import 'inkstone-ui/tokens.css';

:root {
  --accent: light-dark(#7a4a2b, #d9a582);
  --radius-m: 8px;
}
```

`ink-3` is the palest that words may be: 4.5:1 on `ground`, `page` and `raise`.
