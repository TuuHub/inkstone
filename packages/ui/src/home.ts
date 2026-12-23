// Where things are on the screen, and where what opens has to live.

/** A place on the screen, for what opens where the pointer was. */
export interface Spot { x: number; y: number }

/** An open dialog lies above the whole page, so what opens from inside it has to live in it. */
export const homeOf = (anchor: HTMLElement | Spot | null): HTMLElement => (anchor instanceof HTMLElement ? anchor.closest('dialog') : null) ?? document.body;
