// Node and Bun have no parser of their own. This lends them one that knows all
// of HTML and XML, and nothing else of a browser, since nothing else is needed.

import { JSDOM } from 'jsdom';

const before = globalThis.DOMParser;
export const lend = (): void => { globalThis.DOMParser = new JSDOM('').window.DOMParser; };
export const giveBack = (): void => { globalThis.DOMParser = before; };

export const file = async (name: string): Promise<File> => new File([await Bun.file(new URL(`exports/${name}`, import.meta.url)).arrayBuffer()], name);
