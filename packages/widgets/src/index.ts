// What a model wrote, as a page that runs by itself in a frame.

import { widgetMaker as maker, type Maker, type MakerOptions } from './make.ts';

export { HOSTS, type Ask } from './bring.ts';
export { changesIn, mergeChanges, withChanges, withoutChanges, type Change, type Changes, type Sign } from './changes.ts';
export { codeIn, kindOf, runs, titleOf, type Kind } from './code.ts';
export { renew } from './frame.ts';
export { GUIDE } from './guide.ts';
export { policyFor, type Made, type Maker } from './make.ts';
export { told, WidgetError, type Note, type Saying } from './notes.ts';
export { roomFor, SANDBOX, WIDTHS } from './room.ts';

// Here, and not in make.ts, so that what runs without a disk need not know of one.
// The address is put together by hand, as bundlers take `new URL(…, import.meta.url)` for one file they know.
const own = async (file: string): Promise<Uint8Array> => (await import('node:fs/promises')).readFile(new URL(`${import.meta.url.replace(/[^/]*$/u, '')}parts/${file}`));

/** Gives a function that makes widgets. Without `read` the libraries are read from this package. */
export const widgetMaker = ({ read = own, ...rest }: Partial<MakerOptions> = {}): Maker => maker({ read, ...rest });
/** Takes in what somebody wrote, or the answer of a model that it stands in. Throws a WidgetError that says what is wrong with it, and in which line. */
export const makeWidget: Maker = /* @__PURE__ */ widgetMaker();
