// The things on a board that are lists of lines: a column's cards, a list's
// rows, what is to be ticked off. A row is a line of the words, so that what is
// done with one by hand is done to its line, and every other line stays as
// whoever wrote it has it.

/** A line of a list that says whether it is done: `[ ] x`, `- [x] x`. */
export const MARKED = /^\s*(?:[-*+]\s+)?\[([ xX]?)\]\s*(.*?)\r?$/u;
const BOX = /^(\s*(?:[-*+]\s+)?\[)([ xX]?)\]/u;

export const ROWED: ReadonlySet<string> = new Set(['kanban', 'list']);

/** Whether the rows of a list have boxes to tick: one line that has one is enough, and every row has one then. */
export const isTicked = (kind: string, text: string): boolean => kind === 'list' && text.split('\n').some((line) => MARKED.test(line));

/** Whether the first line names the thing and is none of its rows. Where there are boxes, one without a name begins with a box. */
const titled = (boxes: boolean, lines: string[]) => !boxes || (!MARKED.test(lines[0]!) && lines[0]!.trim() !== '');

/** Which lines of the words are drawn as rows, in the order they are drawn (kinds). */
export function rowsOf(kind: string, text: string): number[] {
  const lines = text.split('\n');
  const boxes = isTicked(kind, text);
  const first = titled(boxes, lines) ? 1 : 0;
  return lines.flatMap((line, at) => (at < first || ((kind !== 'list' || boxes) && !line.trim()) ? [] : [at]));
}

/** The words with one box of a list ticked, or ticked no more. */
export function ticked(text: string, row: number): string {
  const lines = text.split('\n');
  const at = isTicked('list', text) ? rowsOf('list', text)[row] : undefined;
  if (at === undefined) return text;
  const line = lines[at]!;
  const box = BOX.exec(line);
  lines[at] = box ? `${box[1]}${box[2]!.trim() ? ' ' : 'x'}]${line.slice(box[0].length)}` : `[x] ${line.trim()}`;
  return lines.join('\n');
}

/** One stretch of the words: `gone` letters go at `at`, and `put` comes there. */
export interface Splice { at: number; gone: number; put: string }
const startOf = (lines: string[], line: number) => lines.slice(0, line).reduce((all, one) => all + one.length + 1, 0);

/** The words of a list with a box to tick before each of its rows, or with none. */
export function withBoxes(text: string, on: boolean): string {
  const lines = text.split('\n');
  const rows = new Set(rowsOf('list', text).filter((at) => lines[at]!.trim()));
  if (on) return lines.map((line, at) => (rows.has(at) && !MARKED.test(line) ? `[ ] ${line.trim()}` : line)).join('\n');
  const plain = lines.map((line) => MARKED.exec(line)?.[2] ?? line).join('\n');
  // Its first row would be taken for its name.
  return rows.has(0) ? `\n${plain}` : plain;
}

/** Takes a row out, and says what it was. */
function cut(kind: string, text: string, row: number): { splices: Splice[]; line: string } | null {
  const lines = text.split('\n');
  const at = rowsOf(kind, text)[row];
  if (at === undefined) return null;
  const line = lines[at]!;
  const last = at === lines.length - 1;
  const splices: Splice[] = [{ at: startOf(lines, at) - (last && at ? 1 : 0), gone: line.length + (last && !at ? 0 : 1), put: '' }];
  if (isTicked(kind, text)) {
    const named = titled(true, lines);
    const rest = lines.toSpliced(at, 1);
    const next = rest.findIndex((one, index) => index >= (named ? 1 : 0) && one.trim() !== '');
    // Nothing is left but empty lines, which would be rows where there are no boxes.
    if (next < 0) { const name = named ? lines[0]!.length : 0; return { splices: [{ at: name, gone: text.length - name, put: '' }], line }; }
    // What comes to stand first is still a row and no name, and the rows keep their boxes when the last line that said so is gone.
    if (!MARKED.test(rest[next]!) && (!named || !rest.some((one) => MARKED.test(one)))) splices.push({ at: startOf(rest, next), gone: 0, put: '[ ] ' });
  }
  return { splices, line };
}

/** Puts a line in as the row of this number, or after the last one. */
function place(kind: string, text: string, row: number, line: string): Splice {
  const lines = text.split('\n');
  const rows = rowsOf(kind, text);
  const before = rows[row];
  const boxes = isTicked(kind, text);
  const nameless = boxes && !titled(boxes, lines);
  // Among rows without boxes it has none either, or all of them would get one.
  const said = nameless && !MARKED.test(line) ? `[ ] ${line.trim()}` : kind === 'list' && !boxes && rows.length ? MARKED.exec(line)?.[2] ?? line : line;
  if (before !== undefined) return { at: startOf(lines, before), gone: 0, put: `${said}\n` };
  // Nothing at all is there: a column and a list are named by their first line, which the row is not.
  if (!text) return { at: 0, gone: 0, put: isTicked(kind, said) ? said : `\n${said}` };
  const after = rows.at(-1) ?? (nameless ? lines.length - 1 : 0);
  return { at: startOf(lines, after) + lines[after]!.length, gone: 0, put: `\n${said}` };
}

const apply = (text: string, splices: Splice[]) => splices.reduce((now, { at, gone, put }) => now.slice(0, at) + put + now.slice(at + gone), text);

/**
 * A row taken from one place to another, as what is done to the words of each.
 * `to.row`: before which row of the target it goes, as that is drawn now.
 * `same`: both are one thing. Null when it stays where it is.
 */
export function moved(kind: string, from: { text: string; row: number }, to: { text: string; row: number }, same: boolean): { from: Splice[]; to: Splice[] } | null {
  if (same && (to.row === from.row || to.row === from.row + 1)) return null;
  const taken = cut(kind, from.text, from.row);
  if (!taken) return null;
  const target = same ? apply(from.text, taken.splices) : to.text;
  const row = same && to.row > from.row ? to.row - 1 : to.row;
  return { from: taken.splices, to: [place(kind, target, row, taken.line)] };
}

// --- A table from elsewhere --------------------------------------------------------------------

/** What a spreadsheet puts on the clipboard: cells apart by tabs, one in quotes where it holds what would end it. */
function tabbed(words: string): string[][] {
  const rows: string[][] = [[]];
  let at = 0;
  while (at <= words.length) {
    let cell: string | null = null;
    if (words[at] === '"') {
      let inside = '';
      let next = at + 1;
      for (; next < words.length; next += 1) {
        if (words[next] === '"') { if (words[next + 1] !== '"') break; next += 1; }
        inside += words[next];
      }
      if (words[next] === '"' && [undefined, '\t', '\n'].includes(words[next + 1])) { cell = inside; at = next + 1; }
    }
    if (cell === null) {
      let end = at;
      while (end < words.length && words[end] !== '\t' && words[end] !== '\n') end += 1;
      cell = words.slice(at, end);
      at = end;
    }
    rows.at(-1)!.push(cell.replaceAll('\n', ' ').trim());
    if (words[at] === '\n') rows.push([]);
    at += 1;
  }
  return rows;
}

const pipes = (line: string) => line.trim().replace(/^\||(?<!\\)\|$/gu, '').split(/(?<!\\)\|/u).map((cell) => cell.trim());

/**
 * The words of a `table` item for what was copied as a table, by tabs or in
 * Markdown. Null where it is no table: what is only indented by tabs is not.
 */
export function tableFrom(words: string): { text: string; rows: number; columns: number } | null {
  const lines = words.replace(/\r\n?/gu, '\n').split('\n');
  while (lines.length && !lines[0]!.trim() && !lines[0]!.includes('\t')) lines.shift();
  while (lines.length && !lines.at(-1)!.trim() && !lines.at(-1)!.includes('\t')) lines.pop();
  if (lines.length < 2) return null;
  if (lines.every((line) => line.includes('|')) && pipes(lines[1]!).every((cell) => /^:?-+:?$/u.test(cell))) {
    return { text: lines.map((line) => line.trim()).join('\n'), rows: lines.length - 1, columns: pipes(lines[0]!).length };
  }
  // A row is not a line: a cell in quotes may go over several. Each row has as many cells as the first, and more than one.
  const rows = tabbed(lines.join('\n'));
  const columns = rows[0]!.length;
  if (columns < 2 || rows.some((row) => row.length !== columns) || rows.every((row) => !row[0])) return null;
  const text = rows.map((row) => {
    const said = row.map((cell) => cell.replaceAll('|', '\\|')).join(' | ');
    // An empty cell at an end would be taken for the frame of the table.
    return row[0] && row.at(-1) ? said : `| ${said} |`;
  }).join('\n');
  return { text, rows: rows.length, columns };
}
