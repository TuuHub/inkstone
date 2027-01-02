// The body has its own history. Between undo and redo somebody may change the title.
// A change made elsewhere is never ours to take back.
import { followTitle, rememberTitle, popPaste } from '../../src/client/title-paste.ts';

const wrong = new Set<string>();
for (const deleted of [true, false]) {
  const prior = { meta: new Map<unknown, unknown>() };
  const paste = { meta: new Map<unknown, unknown>() };
  const stack = [prior, paste];
  const changed = popPaste(stack, () => {
    if (deleted) stack.pop();
    return stack.pop() ?? null;
  });
  if (stack.length !== 1 || stack[0] !== prior || Boolean(changed) === deleted) wrong.add('earlier-edit-undone');
}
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
