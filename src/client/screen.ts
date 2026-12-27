// What is chosen for one screen: its theme, how wide the sidebar is there.
// The browser keeps it. Browsers forget, Safari after a week without a visit,
// so the server is told as well, and a browser that has nothing begins with that.

import { ON_SCREEN, type OnScreen, type Prefs } from '#core/shared/prefs.ts';

/** A phone and a tablet are not like a computer, so neither begins as the other was left. */
export const KIND: 'touch' | 'desk' = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'touch' : 'desk';

let tell: ((name: OnScreen, value: string) => void) | null = null;
export const onChosen = (listener: typeof tell): void => { tell = listener; };
/** Somebody chose this here. Not for what a page does by itself. */
export function told(name: string, value: string): void {
  if ((ON_SCREEN as readonly string[]).includes(name)) tell?.(name as OnScreen, value);
}

/** Puts back what this browser has nothing of. Says whether the interface has to be read again, in another language. */
export function remember(prefs: Prefs): boolean {
  const fresh = Object.entries(prefs[KIND]).filter(([name, value]) => name !== 'text' && name !== 'tools' && localStorage.getItem(name) === null && value !== 'system' && value !== 'regular');
  for (const [name, value] of fresh) {
    localStorage.setItem(name, value);
    // As public/theme.js does before the first paint.
    if (name === 'theme' || name === 'scale') document.documentElement.dataset[name] = value;
  }
  return fresh.some(([name]) => name === 'tongue');
}
