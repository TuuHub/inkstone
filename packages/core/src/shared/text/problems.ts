// What will not come out the way it was meant, in the language of whoever reads it.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import type { Rules } from '../../../../text/src/directives.ts';
import { findProblems as find, type Finding as Found } from '../../../../text/src/problems.ts';
import { said } from '../words.ts';

export interface Finding extends Omit<Found, 'note'> { message: string }

export const findProblems = (doc: ProseMirrorNode, rules: Rules): Finding[] => find(doc, rules).map(({ note, ...found }) => ({ ...found, message: said(note) }));
