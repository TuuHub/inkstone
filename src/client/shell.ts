// What the frame of the app offers to the pages in it. Without the app around
// it, as for a page of the manual read from outside, there is nothing to open.

import * as React from 'react';

import type { Peeks } from './peek.ts';

export interface Shell {
  /** Whether the sidebar is there. What it lists has to be reached in another way while it is not. */
  sideOpen: boolean;
  /** There is a bar below that leads to it, and to the search. */
  tabs: boolean;
  /** On a phone with that bar: back to the sidebar, where this page was opened from it. */
  back?: () => void;
  openSide: () => void;
  /** What the button for that needs to show the sidebar for as long as the mouse is there. */
  peeks?: Peeks;
  openCommand: () => void;
  /** How to write what: every mark a text can hold. */
  openHelp: () => void;
}
export const ShellContext = React.createContext<Shell>({ sideOpen: false, tabs: false, openSide: () => undefined, openCommand: () => undefined, openHelp: () => undefined });
export const useShell = () => React.useContext(ShellContext);
