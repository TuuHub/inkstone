// Where Inkstone's own drawing of a block stands: behind a border no style
// crosses, in the letters and colours of what is around it.

import { isDark } from '../theme.ts';
import { isElsewhere } from './clean.ts';

export interface Shown { html: string; css: string; name?: string; isBlank?: boolean }

/** What is drawn there is looked at, not used. */
const STILL = ':host{display:block}.page[hidden]{display:none}.page{display:flow-root}.page>:first-child{margin-block:0!important}iframe,video,audio,a,button{pointer-events:none}';

export class Stage {
  readonly element = document.createElement('div');
  readonly page = document.createElement('div');
  private styles = document.createElement('style');
  private last = '';

  constructor(private dark: () => boolean = isDark) {
    this.element.className = 'ed-piece-own';
    this.page.className = 'page';
    this.element.attachShadow({ mode: 'open' }).append(this.styles, this.page);
    this.dress();
  }

  get root(): ShadowRoot { return this.element.shadowRoot!; }

  /** With nothing to see there yet, its name stands for it. */
  put({ html, css, name = '', isBlank = false }: Shown): void {
    const { page } = this;
    // The same as before stays as it is: a film does not start over.
    if (css + html !== this.last) {
      this.last = css + html;
      this.styles.textContent = STILL + css;
      const box = document.createElement('template');
      box.innerHTML = html;
      for (const frame of box.content.querySelectorAll('iframe')) if (!isElsewhere(frame.getAttribute('src'))) frame.remove();
      for (const one of box.content.querySelectorAll<HTMLElement>('a, iframe, button, audio, video, summary')) one.tabIndex = -1;
      page.replaceChildren(box.content);
    }
    page.hidden = isBlank || (!page.textContent.trim() && !page.querySelector('img, video, audio, iframe, svg') && !page.firstElementChild?.childElementCount);
    this.element.toggleAttribute('data-blank', page.hidden);
    this.element.dataset.name = name;
  }

  /** The theme around it, said the ways most styles listen to. */
  dress(): void {
    const dark = this.dark();
    this.page.classList.toggle('dark', dark);
    this.page.dataset.theme = dark ? 'dark' : 'light';
  }
}
