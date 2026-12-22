// What the blocks in a text need to know of the library they are in.

import * as React from 'react';

import type { CodeRule, DirectiveGrammar } from '../../shared/text/grammar.ts';
import type { SongSource } from '../../shared/text/music-input.ts';

export interface EditorHost {
  grammar: DirectiveGrammar;
  songSources: SongSource[];
  code: Record<string, CodeRule>;
  previews: boolean;
}

const HostContext = React.createContext<EditorHost | null>(null);
export const HostProvider = HostContext.Provider;

export function useHost(): EditorHost {
  const host = React.useContext(HostContext);
  if (!host) throw new Error('The editor needs a HostProvider around it.');
  return host;
}
