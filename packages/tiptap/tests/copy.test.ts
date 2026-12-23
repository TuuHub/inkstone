import { expect, test } from 'bun:test';
import { Editor } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { CellSelection } from '@tiptap/pm/tables';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';

import { PlainCopy } from '../src/index.ts';
import { inPage, kit } from './page.ts';

inPage();

const on = (html: string) => new Editor({ element: document.createElement('div'), content: html, extensions: [kit(), TaskList, TaskItem.configure({ nested: true }), Table.configure({ View: null }), TableRow, TableHeader, TableCell, PlainCopy.configure({ about: (node) => (node.type.name === 'blockquote' ? 'Said' : '') })] });
const taken = (editor: Editor) => { const { text } = editor.view.serializeForClipboard(editor.state.selection.content()); editor.destroy(); return text; };
const all = (html: string) => { const editor = on(html); editor.commands.selectAll(); return taken(editor); };

test('lists keep their signs and stay together', () => {
  expect(all('<p>To buy</p><ul><li><p>rice</p><ul><li><p>brown</p></li></ul></li><li><p>eggs</p></li></ul><p>and</p><ol start="3"><li><p>go</p><p>home</p></li><li><p>cook</p></li></ol>'))
    .toBe('To buy\n\n- rice\n  - brown\n- eggs\n\nand\n\n3. go\n   home\n4. cook');
  expect(all('<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>a</p></li><li data-type="taskItem"><p>b</p></li></ul>')).toBe('- [x] a\n- [ ] b');
});

test('a table has tabs between its cells', () => {
  const table = '<table><tr><th>Day</th><th>Rain</th></tr><tr><td><p>Mon</p><p>day</p></td><td></td></tr></table>';
  expect(all(`${table}<p>x</p>`)).toBe('Day\tRain\nMon day\t\n\nx');
  const editor = on(table);
  const cells: number[] = [];
  editor.state.doc.descendants((node, pos) => { if (node.type.spec.tableRole === 'header_cell' || node.type.spec.tableRole === 'cell') cells.push(pos); });
  editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, cells[0]!, cells[1])));
  expect(taken(editor)).toBe('Day\tRain');
});

test('the rest is its words', () => {
  expect(all('<h2>Head</h2><p>Some <strong>bold</strong> <a href="https://example.com">link</a><br>here</p><pre><code>let a\n\nlet b</code></pre><hr><blockquote><p>one</p><p>two</p></blockquote><p></p><p>end</p>'))
    .toBe('Head\n\nSome bold link\nhere\n\nlet a\n\nlet b\n\n---\n\nSaid\none\n\ntwo\n\nend');
});

test('a part of a line is only that', () => {
  const editor = on('<ul><li><p>one two</p></li><li><p>three</p></li></ul>');
  editor.commands.setTextSelection({ from: 7, to: 10 });
  expect(taken(editor)).toBe('two');
  const over = on('<ul><li><p>one two</p></li><li><p>three</p></li></ul>');
  over.commands.setTextSelection({ from: 7, to: 16 });
  expect(taken(over)).toBe('- two\n- th');
});
