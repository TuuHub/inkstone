// The line that is written stays at one height, and the text moves past it.

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

/** So long after a key a change is by that key. */
const BY_KEY_MS = 600;

/** How long it takes to come most of the way there. */
const GLIDE_MS = 60;

/** The nearest box around it that scrolls, or the page. */
function scrollerAround(dom: Element): Element {
  const page = document.scrollingElement ?? document.documentElement;
  for (let box = dom.parentElement; box && box !== page && box !== document.body; box = box.parentElement) if (/auto|scroll/u.test(getComputedStyle(box).overflowY)) return box;
  return page;
}
function frameAround(dom: Element): { top: number; height: number } {
  const scroller = scrollerAround(dom);
  return scroller === document.documentElement || scroller === document.body ? { top: 0, height: window.innerHeight } : scroller.getBoundingClientRect();
}

export interface TypewriterOptions {
  /** Asked anew each time. */
  enabled: () => boolean;
  /** How far down what is seen of the text that line stays, from 0 to 1. */
  height: number;
  /** What the text scrolls with. */
  scrollerOf: (dom: Element) => Element;
  /** What is seen of it, without a bar that lies over it. */
  frameOf: (dom: Element) => { top: number; height: number };
}

export const Typewriter = Extension.create<TypewriterOptions>({
  name: 'typewriter',

  addOptions: () => ({ enabled: () => true, height: 0.45, scrollerOf: scrollerAround, frameOf: frameAround }),

  addProseMirrorPlugins() {
    const { enabled, height, scrollerOf, frameOf } = this.options;
    let pressed = -Infinity;
    let frame = 0;
    const by = () => enabled() && performance.now() - pressed < BY_KEY_MS;
    const press = () => { pressed = performance.now(); return false; };
    const leave = () => { pressed = -Infinity; cancelAnimationFrame(frame); return false; };
    /** Step by step and not with a smooth scroll of the browser's: that one ends as soon as Chromium looks for the caret, or a picture further up arrives. */
    const glide = (view: EditorView, then: number) => (now: number) => {
      const { top, bottom } = view.coordsAtPos(view.state.selection.head);
      const box = frameOf(view.dom);
      const off = (top + bottom) / 2 - (box.top + box.height * height);
      if (Math.abs(off) < 1) return;
      const scroller = scrollerOf(view.dom);
      const was = scroller.scrollTop;
      const atOnce = Math.abs(off) > box.height || matchMedia('(prefers-reduced-motion: reduce)').matches;
      // The last bit in whole pixels: less than one of them moves nothing.
      scroller.scrollTop += atOnce ? off : Math.sign(off) * Math.min(Math.abs(off), Math.max(1, Math.abs(off) * (1 - Math.exp((then - now) / GLIDE_MS))));
      if (scroller.scrollTop !== was) frame = requestAnimationFrame(glide(view, now));
    };
    return [new Plugin({
      key: new PluginKey('typewriter'),
      props: {
        handleScrollToSelection: by,
        handleDOMEvents: { keydown: press, beforeinput: press, compositionupdate: press, pointerdown: leave, wheel: leave },
      },
      view: () => ({
        update(view, { doc, selection }) {
          if ((doc.eq(view.state.doc) && selection.eq(view.state.selection)) || !by()) return;
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(glide(view, performance.now()));
        },
        destroy: () => cancelAnimationFrame(frame),
      }),
    })];
  },
});
