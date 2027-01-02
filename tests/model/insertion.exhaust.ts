// The slash menu or file picker has opened at one range. A later selection
// is not a destination. A rewritten target cannot be recovered by its words.
import { Schema } from '@tiptap/pm/model';
import { EditorState, TextSelection, type Selection } from '@tiptap/pm/state';

import { followSelection } from '../../src/client/editor/pending.ts';

const schema = new Schema({ nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} } });
const line = () => schema.node('paragraph', null, schema.text('same'));
const wrong = new Set<string>();
for (const empty of [false, true]) for (let order = 0; order < 4 ** 5; order++) {
  let state = EditorState.create({ doc: schema.node('doc', null, [line(), line()]) });
  let target = 7;
  let chosen: Selection | null = TextSelection.create(state.doc, target, target + (empty ? 0 : 4));
  for (let n = order, i = 0; i < 5 && chosen; i++, n >>= 2) {
    const tr = state.tr;
    switch (n & 3) {
      case 0: tr.insert(0, line()); target += 6; break;
      case 1: tr.setSelection(TextSelection.create(tr.doc, 1, 5)); break;
      case 2: tr.insertText('x', 1); target++; break;
      case 3: tr.replaceWith(target - 1, target + 5, line()); target = -1; break;
    }
    state = state.apply(tr);
    chosen = followSelection(tr, chosen);
    if ((chosen?.from ?? -1) !== target || (chosen && chosen.to !== target + (empty ? 0 : 4))) {
      wrong.add('wrong-insertion');
      break;
    }
  }
}
console.log(`2048 insertion sequences, ${wrong.size} wrong`, [...wrong]);
process.exit(wrong.size ? 1 : 0);
