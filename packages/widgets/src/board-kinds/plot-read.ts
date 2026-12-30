// What a `chart` says, out of its words. Apart from what draws it, which is large
// and which a server that only sizes and tells of one has no use for.

import { PLOTS, type Plot } from './charts.ts';
import { tableRows } from './content.ts';
import { amount } from './kind.ts';

const TYPE = new RegExp(`^\\s*(${PLOTS.join('|')})\\s*(?:[:：]\\s*(.*))?$`, 'iu');

/** What stands where there is no number, which names no series. */
const NONE = /^(?:[-—–−?？/]*|n\/?a|无|無)$/iu;

/** `names`: of the series. `rows`: a label, and what each series has there, null where that is no number. */
export interface Read { type: Plot; title: string; names: string[]; rows: { label: string; values: (number | null)[] }[] }

export function plotRead(text: string): Read {
  const lines = text.split('\n');
  const [, type, title = ''] = TYPE.exec(lines[0]!) ?? [];
  // Without a type it is bars, and a first line that is no row is still the title.
  const named = type ? { type: type.toLowerCase() as Plot, title: title.trim() } : { type: 'bars' as const, title: lines[0]!.includes('|') ? '' : lines[0]!.trim() };
  const table = tableRows((type || named.title ? lines.slice(1) : lines).join('\n'));
  const many = Math.max(1, ...table.map((row) => row.length - 1));
  const [first = [], ...others] = table;
  // One cell short of the rest, its corner was left empty. Else it says the names where none of what it has is a number, or all are years.
  const bare = others.length > 0 && first.length === many && others.some((row) => row.length > many);
  const headed = bare || (others.length > 0 && (first.slice(1).every((cell) => amount(cell) === null) && !first.slice(1).every((cell) => NONE.test(cell)) || first.slice(1).every((cell) => /^(?:19|20)\d\d年?$/u.test(cell))));
  const names = !headed ? [] : bare ? first : first.slice(1);
  return {
    ...named, names: Array.from({ length: many }, (_, at) => names[at] ?? ''),
    rows: (headed ? others : table).map(([label = '', ...cells]) => ({ label, values: Array.from({ length: many }, (_, at) => amount(cells[at] ?? '')) })),
  };
}
/** The names that are shown under the title, each with its colour. The name of one alone is only that where there is no title. */
export const legendOf = ({ type, title, names }: Read): string[] => (type === 'scatter' || !names.some(Boolean) || (names.length === 1 && title) ? [] : names);
