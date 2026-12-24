// What is wrong with a `[!…]` mark, in the language of whoever reads it.

import { checkDirective as check, type DirectiveRead, type Rules } from '../../../../text/src/directives.ts';
import { said } from '../words.ts';

export type { DirectiveRead };
export type DirectiveCheck = { status: 'none' } | { status: 'ok'; directive: DirectiveRead } | { status: 'bad'; message: string };

export function checkDirective(text: string, rules: Rules): DirectiveCheck {
  const found = check(text, rules);
  return found.status === 'bad' ? { status: 'bad', message: said(found.note) } : found;
}
