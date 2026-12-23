// What is on the clipboard for a place that takes words alone: a chat, a mail, a
// terminal.
//
// Tiptap puts an empty line before every item and every cell there, and drops
// what makes a list one. Here a list has its signs, close together, and the rows
// of a table have tabs, as a spreadsheet wants them. Bold and links are only
// words in such a place.

import { Extension, getTextSerializersFromSchema } from '@tiptap/core';
import type { Fragment, Node as ProseMirrorNode, Slice } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';

export interface PlainCopyOptions {
  /** What a block says beside its text, such as the address of a card. It stands over the text. */
  about: (node: ProseMirrorNode) => string;
}

type Role = 'row' | 'cell' | 'header_cell' | 'table' | undefined;
const roleOf = (node: ProseMirrorNode) => node.type.spec.tableRole as Role;
const nodesOf = (content: Fragment): ProseMirrorNode[] => { const all: ProseMirrorNode[] = []; content.forEach((node) => all.push(node)); return all; };

/** The words of a selection, with the signs of lists and the tabs of tables. */
export function plainText(slice: Slice, about: PlainCopyOptions['about'] = () => ''): string {
  const [first] = nodesOf(slice.content);
  if (!first) return '';
  const says = getTextSerializersFromSchema(first.type.schema);

  const inline = (node: ProseMirrorNode): string => nodesOf(node.content)
    .map((child, index) => child.text ?? says[child.type.name]?.({ node: child, pos: 0, parent: node, index, range: { from: 0, to: 0 } }) ?? inline(child)).join('');

  const item = (node: ProseMirrorNode, sign: string): string => {
    const [head = '', ...rest] = write(nodesOf(node.content), '\n').split('\n');
    return [sign + head, ...rest.map((line) => line && ' '.repeat(sign.length) + line)].join('\n');
  };
  const row = (node: ProseMirrorNode): string => nodesOf(node.content).map((cell) => write(nodesOf(cell.content), ' ').replace(/\s+/gu, ' ')).join('\t');

  const one = (node: ProseMirrorNode): string => {
    const { name } = node.type;
    const say = says[name];
    if (say) return say({ node, pos: 0, parent: first, index: 0, range: { from: 0, to: 0 } });
    if (name === 'bulletList') return nodesOf(node.content).map((child) => item(child, '- ')).join('\n');
    if (name === 'orderedList') return nodesOf(node.content).map((child, at) => item(child, `${Number(node.attrs.start ?? 1) + at}. `)).join('\n');
    if (name === 'taskList') return nodesOf(node.content).map((child) => item(child, `- [${child.attrs.checked ? 'x' : ' '}] `)).join('\n');
    if (name === 'horizontalRule') return '---';
    if (roleOf(node) === 'row') return row(node);
    const inside = node.isTextblock ? inline(node) : write(nodesOf(node.content), roleOf(node) === 'table' ? '\n' : '\n\n');
    return [about(node), inside].filter(Boolean).join('\n');
  };
  /** An empty line between paragraphs is one as well. Nothing is left of a block that has no words. */
  const write = (nodes: ProseMirrorNode[], between: string): string => nodes.map((node) => (node.isInline ? node.text ?? '' : one(node))).filter(Boolean).join(between);

  // A part of one line is only that, also where the line is in a list.
  let { content } = slice;
  for (let open = Math.min(slice.openStart, slice.openEnd); open > 0 && content.childCount === 1; open -= 1) {
    const only = content.firstChild!;
    if (only.isTextblock) return inline(only);
    content = only.content;
  }
  return write(nodesOf(slice.content), '\n\n');
}

export const PlainCopy = Extension.create<PlainCopyOptions>({
  name: 'plainCopy',
  // Before Tiptap's own.
  priority: 200,

  addOptions: () => ({ about: () => '' }),

  addProseMirrorPlugins() {
    const { about } = this.options;
    return [new Plugin({ key: new PluginKey('plainCopy'), props: { clipboardTextSerializer: (slice) => plainText(slice, about) } })];
  },
});
