// Addresses become links as they are typed.
//
// Tiptap's link does this for an address with a space after it. One at the end of
// a sentence has a full stop first, and in Chinese there is no space at all. And
// it takes `README.md` for a place in Moldova.

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';

/** What ends an address by itself. */
const WIDE = '\\u3000-\\u303F\\uFF00-\\uFF0F\\uFF1A-\\uFF20\\uFF3B-\\uFF40\\uFF5B-\\uFF65\\u2014\\u2018-\\u201D\\u2026';
const ADDRESS = new RegExp(`(?<![\\w@./-])(?:https?:\\/\\/|www\\.)[^\\s<>"\`${WIDE}]+[\\s${WIDE}]?$`, 'iu');
const ENDS = new RegExp(`[\\s${WIDE}]$`, 'u');

/** An address without what belongs to the sentence around it. A bracket stays where it was opened in the address. */
export function addressIn(words: string): string {
  let address = words.replace(ENDS, '');
  for (;;) {
    const last = address.at(-1) ?? '';
    const open = { ')': '(', ']': '[', '}': '{' }[last];
    if (/[.,;:!?'"*_~]/u.test(last) || (open && address.split(last).length > address.split(open).length)) address = address.slice(0, -1);
    else break;
  }
  return /^(?:https?:\/\/|www\.)(?:[^\s/.]+\.[^\s/.]|localhost\b)/iu.test(address) ? address : '';
}

/** Names of files that are also places: `README.md`, `main.rs`, `build.sh`. */
const FILE = /^[^/?#@:]+\.(?:md|rs|sh|py|pl|ps|cc|mk|ml|tf|zip|mov)$/iu;
/** For `shouldAutoLink` of Tiptap's link: whether it is an address and not a number or the name of a file. With `https://` or `www.` it always is one. */
export function isAddress(words: string): boolean {
  if (/^(?:[a-z][a-z0-9+.-]*:\/\/|www\.|mailto:)/iu.test(words)) return true;
  const host = words.slice(words.lastIndexOf('@') + 1).split(/[/?#:]/u)[0]!;
  return host.includes('.') && !/^\d{1,3}(?:\.\d{1,3}){3}$/u.test(host) && !FILE.test(words);
}

/** The address the caret has just left behind, by a sign after it or by Enter. */
function leftBehind(old: EditorState, state: EditorState): { from: number; to: number; address: string } | null {
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock) return null;
  const entered = $from.parentOffset === 0;
  // Before Enter the caret was at the end of the address, and nothing above it moves.
  const $at = entered ? old.selection.$from : $from;
  if ((entered && !old.selection.empty) || !$at.parent.isTextblock || $at.parent.type.spec.code) return null;
  const text = $at.parent.textBetween(0, $at.parentOffset, undefined, '\ufffc');
  const words = entered || ENDS.test(text) ? text.match(ADDRESS)?.[0] : undefined;
  const address = words && addressIn(words);
  // `【words】（address）` is about to be one link.
  if (!address || (/】[（(]$/u.test(text.slice(0, -words.length)) && words.endsWith('）'))) return null;
  const from = $at.pos - words.length;
  const to = from + address.length;
  return to <= state.doc.content.size && state.doc.textBetween(from, to, '\n', '\ufffc') === address ? { from, to, address } : null;
}

export const LinkTyping = Extension.create({
  name: 'linkTyping',

  addProseMirrorPlugins() {
    const { link, code } = this.editor.schema.marks;
    if (!link) return [];
    return [new Plugin({
      key: new PluginKey('linkTyping'),
      appendTransaction(transactions: readonly Transaction[], old, state) {
        // Only for what is typed: what others write, what is taken back and what is loaded stay as they are.
        const typed = transactions.some(({ docChanged }) => docChanged)
          && !transactions.some((tr) => tr.getMeta('y-sync$') || tr.getMeta('preventAutolink') || tr.getMeta('history$'));
        const size = state.doc.content.size - old.doc.content.size;
        if (!typed || size < 1 || size > 4) return null;
        const it = leftBehind(old, state);
        if (!it || state.doc.rangeHasMark(it.from, it.to, link) || (code && state.doc.rangeHasMark(it.from, it.to, code))) return null;
        return state.tr.addMark(it.from, it.to, link.create({ href: /^www\./iu.test(it.address) ? `https://${it.address}` : it.address })).removeStoredMark(link);
      },
    })];
  },
});
