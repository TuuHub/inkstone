// Safari gives no button the focus on a click. What stands in for that, without a browser.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<main tabindex="-1"><button id="open"><svg></svg></button><input><div contenteditable="true" tabindex="0"><button id="inside"></button></div></main>', { url: 'https://ink.example' });
const globals = ['document', 'window', 'Element', 'HTMLElement', 'Node', 'localStorage', 'navigator'] as const;
const before = new Map(globals.map((name) => [name, (globalThis as Record<string, unknown>)[name]]));
beforeAll(() => { for (const name of globals) (globalThis as Record<string, unknown>)[name] = window[name]; });
afterAll(() => { for (const [name, value] of before) (globalThis as Record<string, unknown>)[name] = value; });

test('a button that was pressed has the focus, unless somebody is writing', async () => {
  const { focusPressed } = await import('../src/client/ui/ui.tsx');
  focusPressed();
  const { document } = window;
  const find = (what: string) => document.querySelector<HTMLElement>(what)!;
  const press = (what: string) => find(what).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  press('#open svg');
  expect(document.activeElement).toBe(find('#open'));
  // Safari leaves it with whatever is around the button.
  find('main').focus();
  press('#open');
  expect(document.activeElement).toBe(find('#open'));
  for (const field of ['input', '[contenteditable]']) {
    find(field).focus();
    press('#open');
    press('#inside');
    expect(document.activeElement).toBe(find(field));
  }
});
