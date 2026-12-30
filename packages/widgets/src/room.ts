// How much room a widget gets, before it is there.

/** Higher than this none becomes. */
export const MOST = 8000;

/**
 * Widths at which it is looked at once, to know how tall it is at any. In pairs
 * where layouts change at once, as at 640 with Tailwind.
 */
export const WIDTHS = [260, 320, 400, 500, 599, 600, 639, 640, 767, 768, 900] as const;

/** A letter of the Chinese ones of the site, with their marks. */
export const CHINESE = /[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u;

/** What the frame is let do. */
export const SANDBOX = 'allow-scripts allow-popups allow-popups-to-escape-sandbox';

/**
 * The style for its frame, for any page and without a script there: in between
 * the widths it was looked at, in proportion. What stands around the frame needs
 * `container-type: inline-size`. One that has no height of its own gets the
 * shape of a film. `sizes`: what `measure` found at `WIDTHS`.
 */
export function roomFor(sizes: readonly number[] | null | undefined, height: number | null = null): string {
  if (height) return `height:${height}px`;
  if (!sizes || sizes.length !== WIDTHS.length) return 'height:auto;aspect-ratio:16/9';
  const steps = WIDTHS.slice(1).flatMap((width, index) => {
    const [from, more] = [WIDTHS[index]!, sizes[index + 1]! - sizes[index]!];
    if (!more) return [];
    const slope = Number((more / (width - from)).toFixed(4));
    // A drawing goes on growing with the page.
    const room = index === WIDTHS.length - 2 && more > 0 ? `max(0px,100cqw - ${from}px)` : `clamp(0px,100cqw - ${from}px,${width - from}px)`;
    return [`${slope}*${room}`];
  });
  return `height:${steps.length ? `calc(${[`${sizes[0]}px`, ...steps].join(' + ')})` : `${sizes[0]}px`}`;
}
