// What agents ask of a board before it is one: places for what has none, and what
// is wrong with it. What cannot be done is for them to put right, like any mistake.

import { BoardError } from '../../../board/src/board.ts';
import * as notes from '../../../board/src/place/notes.ts';
import * as place from '../../../board/src/place/place.ts';
import { Mistake } from './mistake.ts';

const asked = <Said extends unknown[], Answer>(does: (...said: Said) => Answer) => (...said: Said): Answer => {
  try { return does(...said); } catch (error) { throw error instanceof BoardError ? new Mistake(`${error.message}.`) : error; }
};

export const checkChange = asked(notes.checkChange);
export const checkedCode = asked(notes.checkedCode);
export const placed = asked(place.placed);
export const placedCode = asked(place.placedCode);
export const spelled = asked(place.spelled);
