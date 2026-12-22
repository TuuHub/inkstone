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
  /** Puts the mark in the insert menu, under this name. */
  label?: string;
  /** More to find it by there. */
  words?: string[];
  /** How to write one, for agents. */
  about?: string;
  /**
   * An address this mark stands for, as a pattern whose named groups are its
   * attributes: `^https://example\\.com/embed\\?id=(?<id>\\d+)`. A frame of it in an
   * old post becomes the mark, and so does the address pasted on its own.
   */
  from?: string;
}

/** A code block in one of these languages is something else on the site. */
export interface CodeRule {
  label?: string;
  words?: string[];
  about?: string;
  /** What a new one starts with. */
  start?: string;
}

export type DirectiveGrammar = Record<string, DirectiveRule>;

const number: AttributeRule = { pattern: '^[1-9]\\d*$' };

/** The mark an address stands for on this site, written out. */
export function markOf(address: string, grammar: DirectiveGrammar): string | null {
  for (const [name, { from }] of Object.entries(grammar)) {
    const match = from ? address.trim().match(new RegExp(from, 'iu')) : null;
    if (!match) continue;
    const attributes = Object.entries(match.groups ?? {}).filter(([, value]) => value).map(([key, value]) => ` ${key}=${/^[\w-]+$/u.test(value) ? value : `"${value.replaceAll('"', '')}"`}`);
    return `[!${name}${attributes.join('')}]`;
  }
  return null;
}

export function grammarFor(extra: DirectiveGrammar = {}, sources: SongSource[] = []): DirectiveGrammar {
  const keys = ['id', ...sources.map((source) => source.key)];
  return {
    ...extra,
    music: { kind: 'block', attributes: Object.fromEntries(keys.map((key) => [key, number])), exactlyOneOf: [keys] },
  };
}
