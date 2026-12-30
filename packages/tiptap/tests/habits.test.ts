// What somebody types who knows Markdown from plain files.

import { expect, test } from 'bun:test';
import { Editor, type Extensions } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';

import { CjkTyping, LinkTyping, MarkdownHabits, isAddress } from '../src/index.ts';
import { inPage, kit } from './page.ts';

inPage();

const COMMAND = /Mac/u.test(navigator.platform) ? 'metaKey' : 'ctrlKey';

const all = (): Extensions => [
  kit({ link: { defaultProtocol: 'https', shouldAutoLink: isAddress, HTMLAttributes: { target: null, rel: null } } }), TaskList, TaskItem.configure({ nested: true }),
  Table.configure({ View: null }), TableRow, TableHeader, TableCell, CjkTyping, MarkdownHabits, LinkTyping,
];

/** `\n` is Enter, `⇥` Tab, `⇤` chooses the line so far, `Ⓐ` is ⌘A. */
function type(editor: Editor, keys: string): void {
  const { view } = editor;
  for (const key of keys) {
    const { from, to, $from } = view.state.selection;
    const name = { '\n': 'Enter', '⇥': 'Tab', 'Ⓐ': 'a' }[key];
    if (name) { view.someProp('handleKeyDown', (take) => take(view, new window.KeyboardEvent('keydown', { key: name, [COMMAND]: key === 'Ⓐ' }))); continue; }
    if (key === '⇤') { editor.commands.setTextSelection({ from: $from.start(), to: from }); continue; }
    if (!view.someProp('handleTextInput', (take) => take(view, from, to, key, () => view.state.tr.insertText(key, from, to)))) view.dispatch(view.state.tr.insertText(key, from, to));
  }
}

function typed(...parts: string[]): string {
  const editor = new Editor({ element: document.createElement('div'), extensions: all() });
  for (const keys of parts) type(editor, keys);
  const html = editor.getHTML().replace(/ (?:colspan|rowspan|class|style)="[^"]*"/gu, '').replace(/<colgroup>.*?<\/colgroup>/gu, '').replace(/<label>.*?<\/label>/gu, '');
  editor.destroy();
  return html;
}
const task = (words: string, done = false) => `<li data-checked="${done}" data-type="taskItem"><div><p>${words}</p></div></li>`;
const tasks = (...items: string[]) => `<ul data-type="taskList">${items.join('')}</ul>`;

test('a task begins the way it is written in a file', () => {
  expect(typed('- [ ] a\nb')).toBe(tasks(task('a'), task('b')));
  expect(typed('- [x] a')).toBe(tasks(task('a', true)));
  expect(typed('- a\n[ ] b\nc')).toBe(`<ul><li><p>a</p></li></ul>${tasks(task('b'), task('c'))}`);
  expect(typed('- a\n⇥[ ] b')).toBe(`<ul><li><p>a</p>${tasks(task('b'))}</li></ul>`);
  expect(typed('【】 a')).toBe(tasks(task('a')));
  // In the middle of a line it is what it says.
  expect(typed('- a [ ] b')).toBe('<ul><li><p>a [ ] b</p></li></ul>');
  expect(typed('1. [ ] a')).toBe('<ol><li><p>[ ] a</p></li></ol>');
});

test('a list may count with brackets, and a heading may be deeper than there are', () => {
  expect(typed('1) a\nb')).toBe('<ol><li><p>a</p></li><li><p>b</p></li></ol>');
  expect(typed('3) a')).toBe('<ol start="3"><li><p>a</p></li></ol>');
  expect(typed('see 1) a')).toBe('<p>see 1) a</p>');
  const editor = new Editor({ element: document.createElement('div'), extensions: [kit({ heading: { levels: [2, 3] } }), MarkdownHabits] });
  type(editor, '##### a');
  expect(editor.getHTML()).toBe('<h3>a</h3>');
  editor.destroy();
});

test('the sign of a list that is typed again before the next item is not said twice', () => {
  const list = (tag: string, ...items: string[]) => `<${tag}>${items.map((words) => `<li><p>${words}</p></li>`).join('')}</${tag}>`;
  expect(typed('- a\n- b\n* c')).toBe(list('ul', 'a', 'b', 'c'));
  expect(typed('1. a\n2) b\n3） c')).toBe(list('ol', 'a', 'b', 'c'));
  expect(typed('4. a\n5. b')).toBe('<ol start="4"><li><p>a</p></li><li><p>b</p></li></ol>');
  expect(typed('1、 a\n2、 b\n3。 c')).toBe(list('ol', 'a', 'b', 'c'));
  expect(typed('[] a\n[] b\n[x] c\n- [ ] d\n【】 e')).toBe(tasks(task('a'), task('b'), task('c', true), task('d'), task('e')));
  expect(typed('- [ ] a\n- [x] b')).toBe(tasks(task('a'), task('b', true)));
  expect(typed('- a\n⇥- b')).toBe('<ul><li><p>a</p><ul><li><p>b</p></li></ul></li></ul>');
  // A bullet can still turn into something to do.
  expect(typed('- a\n- [ ] b')).toBe(`${list('ul', 'a')}${tasks(task('b'))}`);
  // Another number, another kind of list and the middle of a line are what they say.
  expect(typed('1. a\n7. b')).toBe(list('ol', 'a', '7. b'));
  expect(typed('- a\n2. b')).toBe(list('ul', 'a', '2. b'));
  expect(typed('1. a\n- b')).toBe(list('ol', 'a', '- b'));
  expect(typed('- a\nb - c')).toBe(list('ul', 'a', 'b - c'));
});

test('a sign that was meant comes back with one step', () => {
  const editor = new Editor({ element: document.createElement('div'), extensions: all() });
  type(editor, '- a\n- ');
  expect(editor.getHTML()).toBe('<ul><li><p>a</p></li><li><p></p></li></ul>');
  editor.commands.undoInputRule();
  expect(editor.getHTML()).toBe('<ul><li><p>a</p></li><li><p>- </p></li></ul>');
  editor.destroy();
});

test('three backticks end the code they began', () => {
  expect(typed('```js\nlet a\n```\nb')).toBe('<pre><code>let a</code></pre><p>b</p>');
  // Markdown is full of such lines.
  expect(typed('```md\na\n```\nb')).toBe('<pre><code>a\n```\nb</code></pre>');
  expect(typed('```js\nlet a = ```\nb')).toBe('<pre><code>let a = ```\nb</code></pre>');
});

test('the names of columns begin a table', () => {
  const cell = (tag: string, words = '') => `<${tag}><p>${words}</p></${tag}>`;
  expect(typed('| a | **b** c |\nd')).toBe(`<table><tbody><tr>${cell('th', 'a')}${cell('th', '<strong>b</strong> c')}</tr><tr>${cell('td', 'd')}${cell('td')}</tr></tbody></table><p></p>`);
  expect(typed('| a |\nb')).toBe('<p>| a |</p><p>b</p>');
  expect(typed('a | b\nc')).toBe('<p>a | b</p><p>c</p>');
});

test('chosen words are marked and not replaced', () => {
  expect(typed('word⇤`')).toBe('<p><code>word</code></p>');
  expect(typed('word⇤*')).toBe('<p><em>word</em></p>');
  expect(typed('word⇤**')).toBe('<p><strong>word</strong></p>');
  expect(typed('word⇤***')).toBe('<p><strong><em>word</em></strong></p>');
  expect(typed('word⇤****')).toBe('<p>word</p>');
  expect(typed('word⇤_')).toBe('<p><em>word</em></p>');
  expect(typed('word⇤__')).toBe('<p><strong>word</strong></p>');
  // A sign alone is meant to be replaced.
  expect(typed('-⇤*')).toBe('<p>*</p>');
  expect(typed('word⇤x')).toBe('<p>x</p>');
});

test('everything in code is the code', () => {
  expect(typed('one\n``` two', 'Ⓐx')).toBe('<p>one</p><pre><code>x</code></pre>');
  expect(typed('one\n``` two', 'ⒶⒶx')).toBe('<p>x</p>');
});

test('an address is a link before what ends the sentence', () => {
  const link = (address: string) => `<a href="${address}">${address}</a>`;
  const at = 'https://example.com/a';
  expect(typed(`see ${at}, then`)).toBe(`<p>see ${link(at)}, then</p>`);
  expect(typed(`see ${at}.\nb`)).toBe(`<p>see ${link(at)}.</p><p>b</p>`);
  expect(typed(`- ${at}!\nb`)).toBe(`<ul><li><p>${link(at)}!</p></li><li><p>b</p></li></ul>`);
  expect(typed(`见${at}。好`)).toBe(`<p>见${link(at)}。好</p>`);
  expect(typed(`见（${at}）`)).toBe(`<p>见（${link(at)}）</p>`);
  expect(typed(`(see ${at}_(b)) c`)).toBe(`<p>(see ${link(`${at}_(b)`)}) c</p>`);
  expect(typed('见www.example.com，')).toBe('<p>见<a href="https://www.example.com">www.example.com</a>，</p>');
  expect(typed(`see ${at} b`)).toBe(`<p>see ${link(at)} b</p>`);
  // Not in code, and nothing that is only half there.
  expect(typed(`\`${at}\`. b`)).toBe(`<p><code>${at}</code>. b</p>`);
  expect(typed('https://. b')).toBe('<p>https://. b</p>');
});

test('the name of a file is not an address', () => {
  expect(typed('open README.md and main.rs now')).toBe('<p>open README.md and main.rs now</p>');
  expect(typed('see example.com now')).toBe('<p>see <a href="https://example.com">example.com</a> now</p>');
  expect(['https://a.md', 'www.a.md', 'a.md/b', 'a@b.com', 'mailto:a@b.md'].map(isAddress)).toEqual([true, true, true, true, true]);
  expect(['a.md', 'build.sh', '1.2.3.4', 'localhost'].map(isAddress)).toEqual([false, false, false, false]);
});

test('three stars are both marks at once, and alone on a line a rule', () => {
  expect(typed('so ***it*** is')).toBe('<p>so <strong><em>it</em></strong> is</p>');
  expect(typed('这是***重点***内容')).toBe('<p>这是<strong><em>重点</em></strong>内容</p>');
  expect(typed('a\n***\nb')).toBe('<p>a</p><hr><p>b</p>');
  expect(typed('___\nb')).toBe('<hr><p>b</p>');
  expect(typed('2***3***4')).toBe('<p>2***3***4</p>');
});

test('a link is one with the brackets of a Chinese keyboard too', () => {
  for (const keys of ['【雨】（https://e.com/a）了', '【雨】(https://e.com/a)了']) expect(typed(keys)).toBe('<p><a href="https://e.com/a">雨</a>了</p>');
  expect(typed('【雨】（大）了')).toBe('<p>【雨】（大）了</p>');
});

test('a new line in code begins as far in as the last one', () => {
  const code = (keys: string) => typed(`\`\`\`js \n${keys}`.replace(' \n', ' ')).match(/<code[^>]*>([^]*)<\/code>/u)?.[1];
  expect(code('if (a) {\nb();\nc();\n}\nd();')).toBe('if (a) {\n  b();\n  c();\n}\nd();');
  expect(code('  a\n\nb')).toBe('  a\n\nb');
  expect(code('a\nb')).toBe('a\nb');
  // Three times Enter still leaves it.
  expect(typed('```js   a\n\n\nb')).toEndWith('</pre><p>b</p>');
});
