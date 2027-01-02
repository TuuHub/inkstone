// Two identical links are pasted. Edits, undo, and replies can arrive in either order.
// The answer may only change the original, untouched paragraph, wherever it moved.
import { Schema } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';

import { followPaste } from '../../src/client/editor/pending.ts';

const schema = new Schema({ nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} } });
const line = () => schema.node('paragraph', null, schema.text('link'));
const wrong = new Set<string>();
const first = line();
const split = EditorState.create({ doc: schema.node('doc', null, [first]) }).tr.split(5);
if (followPaste(split, 0) !== 0) wrong.add('lost-on-enter');
// A shared editor can replace a whole container and keep one child intact.
const pair = EditorState.create({ doc: schema.node('doc', null, [line(), first]) });
const together = pair.tr.replaceWith(0, 12, [line(), line(), first]);
if (followPaste(together, 6) !== 12 || followPaste(together, 0) !== null) wrong.add('lost-unmodified-child');
for (let order = 0; order < 8 ** 4; order++) {
  let state = EditorState.create({ doc: schema.node('doc', null, [line(), line()]) });
  const at: (number | null)[] = [0, 6];
  const expected: (number | null)[] = [0, 6];
  for (let n = order, i = 0; i < 4; i++, n >>= 3) {
    const which = n & 1;
    const pos = expected[which];
    if (pos == null) continue;
    const tr = state.tr;
    const action = (n >> 1) & 3;
    if (!action) {
      tr.insert(pos, line());
      expected.forEach((p, j) => { if (p !== null && p >= pos) expected[j] = p + 6; });
    } else {
      if (action === 1) tr.replaceWith(pos, pos + 6, line());
      if (action === 2) tr.insertText('edit', pos + 1, pos + 5);
      if (action === 3) tr.insertText('done', pos + 1, pos + 5);
      expected[which] = null;
    }
    state = state.apply(tr);
    at.forEach((p, j) => {
      if (p !== null) at[j] = followPaste(tr, p);
      if (at[j] !== expected[j]) wrong.add('answer-at-wrong-place');
    });
  }
}
console.log(`4096 paste sequences, ${wrong.size} wrong`, [...wrong]);
process.exit(wrong.size ? 1 : 0);
