// A page without a browser, to put an editor on.

import { afterAll, beforeAll } from 'bun:test';
import { StarterKit, type StarterKitOptions } from '@tiptap/starter-kit';
import { JSDOM } from 'jsdom';

const globals = globalThis as unknown as Record<string, unknown>;
const NAMES = ['window', 'document', 'navigator', 'getComputedStyle', 'MutationObserver', 'HTMLElement', 'Node', 'Element', 'DOMParser', 'requestAnimationFrame', 'cancelAnimationFrame', 'innerHeight', 'innerWidth'];
const before = new Map(NAMES.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));

/** For the tests of one file. The others run in the same process, and without a page. */
export function inPage(): void {
  beforeAll(() => {
    const window = new JSDOM('', { pretendToBeVisual: true }).window as unknown as Record<string, unknown>;
    for (const name of NAMES) {
      const it = name === 'window' ? window : window[name];
      Object.defineProperty(globalThis, name, { value: typeof it === 'function' && /^[a-z]/u.test(name) ? (it as () => void).bind(window) : it, configurable: true, writable: true });
    }
  });
  afterAll(() => { for (const [name, had] of before) if (had) Object.defineProperty(globalThis, name, had); else delete globals[name]; });
}

/** Without an empty line after everything. */
export const kit = (options: Partial<StarterKitOptions> = {}) => StarterKit.configure({ trailingNode: false, ...options });
