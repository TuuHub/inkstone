// What hands do that have written Markdown in a plain file.
//
// Tiptap has rules for most of it. Missing are a task written as `- [ ]`, a list
// as `1)`, its sign typed again before the next item, headings deeper than there
// are, a table as `| a | b |`, a rule as `***`, `***both***` marks at once, and the
// three backticks that end a block of code.
// In code a new line begins as far in as the last one.

import { Extension, InputRule, textblockTypeInputRule, wrappingInputRule, type Editor, type Range } from '@tiptap/core';
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';

import { whileWide } from './cjk.ts';

const TASK = /^\s*(?:\[([ xX])?\]|【([ xX])?】)\s$/u;

/** What a list is begun with. */
const SIGN = /^\s*(?:[-+*]|(\d{1,9})(?:[.)）]|([。．、]))|\[([ xX])?\]|(【)([ xX])?】)\s$/u;

export interface MarkdownHabitsOptions {
  /** Whether full-width brackets do what the usual ones do, asked at each key. */
  wide: () => boolean;
}

/** An item of a list with bullets that turns out to be something to do. The others stay what they are. */
function toTask(state: EditorState, tr: Transaction, checked: boolean): boolean {
  const { taskList, taskItem, bulletList } = state.schema.nodes;
  const { $from } = tr.selection;
  if (!taskList || !taskItem || !bulletList || $from.depth < 3 || $from.node(-2).type !== bulletList || $from.index(-1) !== 0) return false;
  const list = $from.node(-2);
  const at = $from.index(-2);
  const { content } = $from.node(-1);
  if (!taskItem.validContent(content)) return false;
  const items: ProseMirrorNode[] = [];
  list.forEach((item) => items.push(item));
  const task = taskItem.create({ checked }, content);
  let from = $from.before(-2);
  const parts: ProseMirrorNode[] = [];
  let caret = 1;
  if (at > 0) { parts.push(list.copy(Fragment.from(items.slice(0, at)))); caret += parts[0]!.nodeSize; }
  // The list of tasks right above goes on.
  const above = at === 0 ? tr.doc.resolve(from).nodeBefore : null;
  if (above?.type === taskList) {
    caret += above.content.size;
    parts.push(above.copy(above.content.append(Fragment.from(task))));
    from -= above.nodeSize;
  } else parts.push(taskList.create(null, task));
  if (at < items.length - 1) parts.push(list.copy(Fragment.from(items.slice(at + 1))));
  tr.replaceWith(from, $from.after(-2), parts);
  tr.setSelection(TextSelection.create(tr.doc, from + caret + 2));
  return true;
}

/** An item has its sign already: whoever goes on as in a file types it once more. */
function dropSign({ doc }: EditorState, tr: Transaction, { from, to }: Range, [typed, number, wideNumber, mark, wideMark, inWide]: RegExpMatchArray, wide: boolean): boolean {
  const $at = doc.resolve(from);
  if ($at.depth < 3 || $at.index(-1) !== 0 || ((wideNumber || wideMark) && !wide)) return false;
  const list = $at.node(-2);
  const isTask = typed!.includes('[') || Boolean(wideMark);
  if (list.type.name === 'orderedList' ? Number(number) !== Number(list.attrs.start ?? 1) + $at.index(-2) : number || (isTask ? list.type.name !== 'taskList' : !/^(?:bullet|task)List$/u.test(list.type.name))) return false;
  tr.delete(from, to);
  if (isTask) tr.setNodeAttribute($at.before(-1), 'checked', /x/iu.test(mark ?? inWide ?? ''));
  return true;
}

/** ``` on a line of its own ends the code, as it does in a file. Markdown and its kin write about such lines. */
function endCode(editor: Editor): boolean {
  const { state } = editor;
  const { $from, empty } = state.selection;
  const { parent } = $from;
  if (!empty || !parent.type.spec.code || $from.parentOffset !== parent.content.size || /^(?:md|mdx|markdown)\b/iu.test(String(parent.attrs.language ?? ''))) return false;
  const text = parent.textContent;
  const line = text.slice(text.lastIndexOf('\n') + 1);
  if (text === line || !/^(?:```|···|｀｀｀)$/u.test(line)) return false;
  const paragraph = state.schema.nodes.paragraph!;
  const after = $from.after();
  if (!$from.node(-1).canReplaceWith($from.indexAfter(-1), $from.indexAfter(-1), paragraph)) return false;
  const { tr } = state;
  tr.insert(after, paragraph.create());
  tr.setSelection(TextSelection.create(tr.doc, after + 1));
  tr.delete($from.pos - line.length - 1, $from.pos);
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/** A line under this one in code, as far in, and further after an opening bracket. */
function goOnInCode(editor: Editor): boolean {
  const { state } = editor;
  const { $from, $to } = state.selection;
  const { parent } = $from;
  const text = parent.textContent;
  // Two empty lines at the end are the way out of it.
  if (!parent.type.spec.code || !$from.sameParent($to) || (state.selection.empty && $from.parentOffset === text.length && text.endsWith('\n\n'))) return false;
  const line = text.slice(text.lastIndexOf('\n', $from.parentOffset - 1) + 1, $from.parentOffset);
  const far = /^[ \t]*/u.exec(line)![0];
  if (!far && !/[{[(]$/u.test(line)) return false;
  // Nothing was written that far in.
  if (far === line && state.selection.empty) {
    if (/^[ \t]*(?:\n|$)/u.test(text.slice($from.parentOffset))) { editor.view.dispatch(state.tr.insertText('\n', $from.pos - far.length, $to.pos).scrollIntoView()); return true; }
  }
  const step = /[{[(]$/u.test(line) ? (far.includes('\t') ? '\t' : '  ') : '';
  editor.view.dispatch(state.tr.insertText(`\n${far}${step}`, $from.pos, $to.pos).scrollIntoView());
  return true;
}

/** `| a | b |` and Enter: these are the names of the columns. */
function beginTable(editor: Editor): boolean {
  const { state } = editor;
  const { table, tableRow, tableHeader, tableCell, paragraph } = state.schema.nodes;
  const { $from, empty } = state.selection;
  const { parent } = $from;
  if (!table || !tableRow || !tableHeader || !tableCell || !paragraph || !empty || parent.type !== paragraph || $from.parentOffset !== parent.content.size) return false;
  if (!/^\s*\|(?:[^|]*[^|\s][^|]*\|){2,}\s*$/u.test(parent.textBetween(0, parent.content.size, undefined, '\ufffc'))) return false;
  if (!$from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), table)) return false;
  // Where the bars are, so that bold and links go along.
  const bars: number[] = [];
  parent.forEach((child, offset) => { if (child.isText) for (const { index } of child.text!.matchAll(/\|/gu)) bars.push(offset + index); });
  const names = bars.slice(0, -1).map((bar, index) => {
    const words = parent.textBetween(bar + 1, bars[index + 1]!, undefined, '\ufffc');
    const from = bar + 1 + words.length - words.trimStart().length;
    return tableHeader.create(null, paragraph.create(null, parent.content.cut(from, from + words.trim().length)));
  });
  const first = tableRow.create(null, names);
  const made = table.create(null, [first, tableRow.create(null, names.map(() => tableCell.create(null, paragraph.create())))]);
  const from = $from.before();
  const { tr } = state;
  const last = $from.indexAfter(-1) === $from.node(-1).childCount;
  tr.replaceWith(from, $from.after(), last ? [made, paragraph.create()] : [made]);
  tr.setSelection(TextSelection.create(tr.doc, from + 1 + first.nodeSize + 3));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/** `***` or `___` and Enter: a rule across the page. `---` is one already without it. */
function drawRule(editor: Editor): boolean {
  const { state } = editor;
  const { horizontalRule, paragraph } = state.schema.nodes;
  const { $from, empty } = state.selection;
  if (!horizontalRule || !empty || $from.parent.type !== paragraph || $from.parentOffset !== $from.parent.content.size || !/^(?:\*{3,}|_{3,})$/u.test($from.parent.textContent)) return false;
  if (!$from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), horizontalRule)) return false;
  const from = $from.before();
  const { tr } = state;
  tr.replaceWith(from, $from.after(), [horizontalRule.create(), paragraph.create()]);
  tr.setSelection(TextSelection.create(tr.doc, from + 2));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/** In code all of it is the code, and only then the whole text. */
function chooseCode(editor: Editor): boolean {
  const { state } = editor;
  const { $from, $to } = state.selection;
  if (!$from.parent.type.spec.code || !$from.sameParent($to) || !$from.parent.content.size) return false;
  if ($from.parentOffset === 0 && $to.parentOffset === $to.parent.content.size) return false;
  editor.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, $from.start(), $from.end())));
  return true;
}

export const MarkdownHabits = Extension.create<MarkdownHabitsOptions>({
  name: 'markdownHabits',
  // Before a code block and a list have their way with Enter.
  priority: 200,

  addOptions: () => ({ wide: () => true }),

  addInputRules() {
    const { wide } = this.options;
    const { orderedList, heading, taskList, taskItem } = this.editor.schema.nodes;
    const { bold, italic } = this.editor.schema.marks;
    const levels = (this.editor.extensionManager.extensions.find(({ name }) => name === 'heading')?.options as { levels?: number[] } | undefined)?.levels ?? [1, 2, 3, 4, 5, 6];
    return [
      ...(bold && italic ? [new InputRule({
        find: /(?<![*\\\p{Script=Latin}\p{N}])\*\*\*([^*\s](?:[^*]*[^*\s])?)\*\*\*$/u,
        handler: ({ state, range }) => {
          const { tr } = state;
          tr.addMark(range.from + 3, range.to - 3, bold.create()).addMark(range.from + 3, range.to - 3, italic.create());
          tr.delete(range.to - 3, range.to).delete(range.from, range.from + 3).removeStoredMark(bold).removeStoredMark(italic);
        },
      })] : []),
      new InputRule({ find: SIGN, handler: ({ state, range, match }) => (dropSign(state, state.tr, range, match, wide()) ? undefined : null) }),
      ...(orderedList ? [wrappingInputRule({ find: /^\s*(\d{1,9})[)）]\s$/u, type: orderedList, getAttributes: (match) => ({ start: Number(match[1]) }) })] : []),
      ...(heading && levels.length ? [textblockTypeInputRule({ find: /^(#{1,6})\s$/u, type: heading, getAttributes: (match) => ({ level: levels.find((level) => level >= match[1]!.length) ?? levels.at(-1)! }) })] : []),
      ...(taskList && taskItem ? [
        new InputRule({
          find: TASK,
          handler: ({ state, range, match }) => {
            if (/【/u.test(match[0]) && !wide()) return null;
            const { tr } = state;
            const $at = tr.doc.resolve(range.from);
            if ($at.depth < 3 || $at.node(-1).type.name !== 'listItem') return null;
            tr.delete(range.from, range.to);
            return toTask(state, tr, /x/iu.test(match[1] ?? match[2] ?? '')) ? undefined : null;
          },
        }),
        whileWide(wide, wrappingInputRule({ find: /^\s*【([ xX])?】\s$/u, type: taskItem, getAttributes: (match) => ({ checked: /x/iu.test(match[1] ?? '') }) })),
      ] : []),
    ];
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => endCode(this.editor) || goOnInCode(this.editor) || beginTable(this.editor) || drawRule(this.editor),
      'Mod-a': () => chooseCode(this.editor),
    };
  },

  addProseMirrorPlugins() {
    const { bold, italic, code } = this.editor.schema.marks;
    return [new Plugin({
      key: new PluginKey('markdownHabits'),
      props: {
        // Around chosen words, `, * and _ are marks. Alone they would take the place of the words.
        handleTextInput(view, from, to, text) {
          const { state } = view;
          const $from = state.doc.resolve(from);
          // A closing bracket goes back to where the opening one began.
          if (from === to && $from.parent.type.spec.code && /^[}\])]$/u.test(text)) {
            const line = $from.parent.textContent.slice(0, $from.parentOffset).split('\n').at(-1)!;
            const back = /^[ \t]*(\t| {2})$/u.exec(line)?.[1];
            if (!back) return false;
            view.dispatch(state.tr.insertText(text, from - back.length, to).scrollIntoView());
            return true;
          }
          if (from === to || !/^[`*_]$/u.test(text) || !$from.sameParent(state.doc.resolve(to)) || $from.parent.type.spec.code) return false;
          if (!/[\p{L}\p{N}]/u.test(state.doc.textBetween(from, to))) return false;
          const all = (mark: typeof bold) => { let every = Boolean(mark); state.doc.nodesBetween(from, to, (node) => { if (node.isText && !mark!.isInSet(node.marks)) every = false; }); return every; };
          const { tr } = state;
          if (text === '`') {
            if (!code || !$from.parent.type.allowsMarkType(code)) return false;
            if (all(code)) tr.removeMark(from, to, code); else tr.addMark(from, to, code.create());
          } else {
            if (!bold || !italic || all(code)) return false;
            // *so*, **so** and ***so***, one after the other.
            if (all(italic) && !all(bold)) tr.removeMark(from, to, italic).addMark(from, to, bold.create());
            else if (all(italic)) tr.removeMark(from, to, italic).removeMark(from, to, bold);
            else tr.addMark(from, to, italic.create());
          }
          view.dispatch(tr.scrollIntoView());
          return true;
        },
      },
    })];
  },
});
