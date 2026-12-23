// Inkstone without its pages: the library, who may do what in it, and every way
// in that is not a page. What the app itself runs on, in one call.

import { LINK_MINUTES } from './server/auth.ts';
import { Live } from './server/live.ts';
import { DATA, readConfig } from './server/machine.ts';

export interface Setup {
  /** The folder for all that it keeps, made when it is not there. `data` by itself. */
  data?: string;
  /** Where it is reached from outside, such as `https://write.example.com`. */
  origin?: string;
  /** 4680 by itself. */
  port?: number;
  /** The folder with the pages of the app. Without them only programs can come in. */
  pages?: string;
}

export interface Inkstone {
  readonly origin: string;
  /**
   * A new key for a program of this name, for `/v1` and `/mcp`. Only its hash is kept.
   * The key that name had before is good no more.
   */
  key(name: string, may: 'read' | 'suggest' | 'write' | 'publish'): string;
  /** An address that signs the owner in, once. It takes the pages of the app. */
  link(minutes?: number): string;
  close(): void;
}

/** Opens the library in a folder and answers for it. Anything else is set in the environment and in `config.json`, as for the app. */
export function inkstone({ data = DATA, origin, port, pages }: Setup = {}): Inkstone {
  const env = { ...process.env, ...(origin === undefined ? {} : { ORIGIN: origin }), ...(port === undefined ? {} : { PORT: String(port) }) };
  // What runs is another one after it went back to an earlier copy, so it is asked for each time.
  const live = new Live(() => readConfig(env, data), data, { dist: pages ?? null });
  return {
    get origin() { return live.app.config.origin; },
    key(name, may) {
      const key = live.app.auth.keyFor(name, may);
      if (!key) throw new Error(`No key can be made for "${name}" with "${may}"`);
      return key;
    },
    link: (minutes = LINK_MINUTES) => live.app.auth.makeLink(minutes),
    close: () => live.close(),
  };
}
