// What is begun with one pointer is gone on with and ended by that one: another
// finger, a pen or a mouse beside it neither moves it nor lets go of it.

/**
 * Hears at `on` what `pointer` does from here on. `end`: it is let go, or the
 * system takes it away. Gives what stops hearing.
 */
export function hear(on: EventTarget, pointer: number, move: (event: PointerEvent) => void, end: (event: PointerEvent) => void): () => void {
  const only = (run: (event: PointerEvent) => void) => (event: Event) => { if ((event as PointerEvent).pointerId === pointer) run(event as PointerEvent); };
  const all = [['pointermove', only(move)], ['pointerup', only(end)], ['pointercancel', only(end)]] as const;
  for (const [name, heard] of all) on.addEventListener(name, heard);
  return () => { for (const [name, heard] of all) on.removeEventListener(name, heard); };
}
