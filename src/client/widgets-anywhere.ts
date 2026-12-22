// `/widgets.js`, for a page that shows widgets and wants them to go with its
// own light and grow with what is in them. It takes one line in the page, and
// the widgets stand there without it too.

import { hold, type Held, type Light } from './widget-host.ts';

const held = new Map<HTMLIFrameElement, Held>();

/** What is behind it: said by its colour, whatever way the page has of being dark. */
function lightOf(element: Element): Light {
  const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  for (let at: Element | null = element.parentElement; at; at = at.parentElement) {
    dot.clearRect(0, 0, 1, 1);
    dot.fillStyle = getComputedStyle(at).backgroundColor;
    dot.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0, there = 0] = dot.getImageData(0, 0, 1, 1).data;
    if (there > 127) return red * 0.3 + green * 0.59 + blue * 0.11 < 128 ? 'dark' : 'light';
  }
  return getComputedStyle(document.documentElement).colorScheme.includes('dark') && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function look(): void {
  for (const [frame, one] of held) if (!frame.isConnected) { one.stop(); held.delete(frame); }
  for (const frame of document.querySelectorAll<HTMLIFrameElement>('iframe[data-widget]')) {
    const light = lightOf(frame);
    const one = held.get(frame);
    if (one) one.light(light);
    else held.set(frame, hold(frame, { light }));
  }
}

let timer = 0;
const soon = () => { clearTimeout(timer); timer = window.setTimeout(look, 60); };
const begin = () => {
  look();
  // The page turns dark, or shows another post without being loaded again.
  const watch = new MutationObserver(soon);
  for (const element of [document.documentElement, document.body]) watch.observe(element, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-mode'] });
  watch.observe(document.body, { childList: true, subtree: true });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', soon);
};
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', begin, { once: true });
else begin();
