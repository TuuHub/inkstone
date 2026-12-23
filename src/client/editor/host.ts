// What the blocks in a text need to know of the library they are in.

import * as React from 'react';

import type { Blocks } from '#core/shared/blocks/draw.ts';
import type { CodeRule, DirectiveGrammar } from '#core/shared/text/grammar.ts';
import type { Markup } from '#core/shared/text/html.ts';
import type { SongSource } from '#core/shared/text/music-input.ts';

export interface EditorHost {
  blocks: Blocks;
  grammar: DirectiveGrammar;
  code: Record<string, CodeRule>;
  songSources: SongSource[];
  markup: Markup;
  /** Whether there is a site to ask what it makes of a block, and the ones it named itself. */
  previews: boolean;
  named: ReadonlySet<string>;
}

const HostContext = React.createContext<EditorHost | null>(null);
export const HostProvider = HostContext.Provider;

export function useHost(): EditorHost {
  const host = React.useContext(HostContext);
  if (!host) throw new Error('The editor needs a HostProvider around it.');
  return host;
}
