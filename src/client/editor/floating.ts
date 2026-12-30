// Placing a panel against the text: under a caret, over a selection.

import { autoUpdate, computePosition, flip, offset, shift, size, type Placement } from '@floating-ui/dom';
import * as React from 'react';

/** On a transaction whose selection is an example: the next letter takes its place, and no bar comes for it. */
export const TO_WRITE_OVER = 'toWriteOver';

export interface FloatingOptions {
  open: boolean;
  /** Where to point, in viewport coordinates. Read again on every scroll and resize. */
  anchor: () => DOMRect | null;
  /** The element that scrolls with the anchor. */
  context: HTMLElement | null;
  placement?: Placement;
  gap?: number;
  /** Anything that should make it look again (the caret moved, the content grew). */
  watch?: unknown;
}

export function useFloating<T extends HTMLElement>(options: FloatingOptions): React.RefObject<T | null> {
  const ref = React.useRef<T>(null);
  const { open, context, placement = 'bottom-start', gap = 6, watch } = options;
  const anchor = React.useRef(options.anchor);
  React.useLayoutEffect(() => { anchor.current = options.anchor; }, [options.anchor]);

  React.useLayoutEffect(() => {
    const panel = ref.current;
    if (!open || !panel || !context) return;
    let last = new DOMRect();
    const reference = {
      getBoundingClientRect: () => (last = anchor.current() ?? last),
      contextElement: context,
    };
    return autoUpdate(reference, panel, () => {
      void computePosition(reference, panel, {
        placement,
        middleware: [
          offset(gap),
          flip({ padding: 12 }),
          // Sideways it keeps to the text column, which is where the eye already is.
          shift({ boundary: context, padding: 0 }),
          size({
            padding: 12,
            apply: ({ availableHeight }) => panel.style.setProperty('--room', `${Math.floor(availableHeight)}px`),
          }),
        ],
      }).then(({ x, y, placement: side }) => {
        panel.style.left = `${Math.round(x)}px`;
        panel.style.top = `${Math.round(y)}px`;
        panel.dataset.side = side.split('-')[0];
        panel.dataset.placed = '';
      });
    });
  }, [open, context, placement, gap, watch]);

  return ref;
}
