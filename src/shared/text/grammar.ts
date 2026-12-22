// `[!name key=value]` marks. A few are built in; a site can name more of its
// own in the config, and the editor checks those the same way.

import type { SongSource } from './music-input.ts';

export interface AttributeRule {
  required?: boolean;
  pattern?: string;
  enum?: string[];
  minLength?: number;
  max?: number;
}

export interface DirectiveRule {
  /** `inline` marks open a line that goes on; the others stand alone. */
  kind: 'block' | 'inline';
  attributes?: Record<string, AttributeRule>;
  exactlyOneOf?: string[][];
  /**
   * For marks that said something about the whole post, which has a field for it
   * now: where each attribute goes when an old post is brought in. `title:en`,
   * `excerpt`, or `credit.ai` and `credit.note` for an entry in the credits.
   */
  moves?: Record<string, string>;
}

export type DirectiveGrammar = Record<string, DirectiveRule>;

const number: AttributeRule = { pattern: '^[1-9]\\d*$' };

export function grammarFor(extra: DirectiveGrammar = {}, sources: SongSource[] = []): DirectiveGrammar {
  const keys = ['id', ...sources.map((source) => source.key)];
  return {
    ...extra,
    music: { kind: 'block', attributes: Object.fromEntries(keys.map((key) => [key, number])), exactlyOneOf: [keys] },
  };
}
