/** Keys as they stand on the keyboard: `⌘K` on a Mac, `Ctrl K` elsewhere. */
export const keysOn = (mac: boolean, text: string): string => (mac ? text : text.replaceAll('⌘', 'Ctrl ').replaceAll('⇧', 'Shift ').replaceAll('⌥', 'Alt '));
