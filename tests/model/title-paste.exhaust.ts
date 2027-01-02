// The body has its own history. Between undo and redo somebody may change the title.
// A change made elsewhere is never ours to take back.
import { followTitle, rememberTitle } from '../../src/client/title-paste.ts';

const wrong = new Set<string>();
for (let order = 0; order < 256; order++) {
  let item = { meta: new Map<unknown, unknown>() };
  let title = 'new';
  let expected = title;
  let ours = true;
  rememberTitle(item, { field: 'title', was: 'old', set: title });
  for (let i = 0; i < 8; i++) {
    if (order & (1 << i)) {
      ours = false;
      expected = title = 'another';
    }
    const other = { meta: new Map<unknown, unknown>() };
    const way = i % 2 ? 'redo' : 'undo';
    const change = followTitle(item, other, way, { title });
    if (change) title = change.value;
    if (ours) expected = way === 'undo' ? 'old' : 'new';
    if (title !== expected) wrong.add('title-out-of-step');
    item = other;
  }
}
console.log(`256 title sequences, ${wrong.size} wrong`, [...wrong]);
process.exit(wrong.size ? 1 : 0);
