// `[!name key=value]` marks. A few are built in; a site can name more of its
// own in the config, and the editor checks those the same way.

import { songRule, type Rule } from '../../../../text/src/directives.ts';
import type { SongSource } from '../../../../text/src/songs.ts';

export { markOf, type AttributeRule } from '../../../../text/src/directives.ts';

export interface DirectiveRule extends Rule {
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

export const grammarFor = (extra: DirectiveGrammar = {}, sources: SongSource[] = []): DirectiveGrammar => ({ ...extra, ...songRule(sources) });
