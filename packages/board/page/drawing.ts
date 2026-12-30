// What was drawn, to be shown as it is where nothing draws (drawn.ts).

import type { Drawn, Reach } from '../src/drawn.ts';

/** The address of this very script, as the page has it: another one may draw otherwise. */
const DREW = document.currentScript?.getAttribute('src') ?? '';

/** Null where a browser would not read it back as it is. */
export function drawingOf(canvas: HTMLElement, all: Reach): (Drawn & { drew: string }) | null {
  const copy = canvas.cloneNode(true) as HTMLElement;
  // Where it lies in its window is for each reader to say.
  copy.removeAttribute('style');
  copy.querySelector('.x6-graph-svg-viewport')?.removeAttribute('transform');
  // What runs is put in again, each into its own place.
  for (const frame of copy.querySelectorAll('iframe')) {
    frame.parentElement!.dataset.runs = frame.closest('[data-cell-id]')?.getAttribute('data-cell-id') ?? '';
    frame.parentElement!.title = frame.title;
    frame.remove();
  }
  // The rule that charts bring for their own pointer. Nothing in them is pressed here.
  for (const sheet of copy.querySelectorAll('style')) sheet.remove();
  // X6 marks with comments what lies over what.
  const marks = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT);
  const notes: Comment[] = [];
  while (marks.nextNode()) notes.push(marks.currentNode as Comment);
  for (const note of notes) note.remove();
  // A page in words has one body, and that is not one of these.
  for (const body of copy.querySelectorAll('foreignObject > body')) {
    const inside = document.createElement('div');
    inside.style.cssText = body.getAttribute('style') ?? '';
    inside.append(...body.childNodes);
    body.replaceWith(inside);
  }
  const again = document.createElement('div');
  const html = copy.outerHTML;
  again.innerHTML = html;
  return again.innerHTML === html ? { html, all, drew: DREW } : null;
}
