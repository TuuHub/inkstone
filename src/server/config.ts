// How this Inkstone meets the site it writes for: read once, from the data
// folder and the environment. Secrets come from the environment only. What the
// owner likes is a record like the others, changed under settings.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { grammarFor, type CodeRule, type DirectiveGrammar } from '../shared/text/grammar.ts';
import type { SongSource } from '../shared/text/music-input.ts';
import { DATA } from './db.ts';

interface File {
  /** Marks of the site's own that a text may hold. */
  directives?: DirectiveGrammar;
  /** Code languages that the site draws as something of its own. */
  code?: Record<string, CodeRule>;
  /** Shows a piece of a text the way the site will. */
  preview?: string;
  songSources?: { key: string; label: string; address: string; lookup: string }[];
  site?: {
    /** Where a post ends up: `https://example.com/blog/{slug}`. */
    post: string;
    /** The same for a translation: `https://example.com/{lang}/blog/{slug}`. */
    translation?: string;
  };
}

export interface Config {
  directives: DirectiveGrammar;
  grammar: DirectiveGrammar;
  code: Record<string, CodeRule>;
  preview: string | null;
  songSources: (SongSource & { lookup: string })[];
  site: { post: string; translation: string } | null;
  /** Where the picture search asks, and as whom. */
  unsplash: { key: string; address: string } | null;
  /** Called when something goes out or comes back in. A deploy hook will do. */
  hook: string | null;
  /** Signs calls to the hook, and lets the site read what is published. */
  siteToken: string | null;
  /** Where browsers reach this server. */
  origin: string;
  port: number;
}

export function readConfig(env: Record<string, string | undefined> = process.env, folder = DATA): Config {
  const path = join(folder, 'config.json');
  const file = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as File) : {};
  const songSources = (file.songSources ?? []).map((source) => ({ ...source, address: new RegExp(source.address, 'iu') }));
  const port = Number(env.PORT ?? 4680);
  return {
    directives: file.directives ?? {},
    grammar: grammarFor(file.directives, songSources),
    code: file.code ?? {},
    preview: file.preview ?? null,
    songSources,
    site: file.site ? { post: file.site.post, translation: file.site.translation ?? file.site.post } : null,
    unsplash: env.UNSPLASH_ACCESS_KEY ? { key: env.UNSPLASH_ACCESS_KEY, address: env.UNSPLASH_ADDRESS || 'https://api.unsplash.com' } : null,
    hook: env.SITE_HOOK || null,
    siteToken: env.SITE_TOKEN || null,
    origin: (env.ORIGIN ?? `http://localhost:${port}`).replace(/\/$/u, ''),
    port,
  };
}
