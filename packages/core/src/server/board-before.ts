// A text as it would stand without what agents did (unread.ts) has its boards in
// the shared maps as they would be, and in the text the pictures they had then.
// Where people went on with a board afterwards, the picture there is theirs and
// shows the agent's change too, so it would look as if nothing had been changed.

import * as Y from 'yjs';

import { boardChanges } from '../../../widgets/src/board-changes.ts';
import { boardCode, boardFrom, boardIds, isBoard } from '../../../widgets/src/board.ts';
import { begunIn, joinLive, liveName, readLive } from '../../../widgets/src/board-live.ts';
import { widgetName } from '../shared/text/widgets.ts';
import type { Widgets } from './widgets.ts';

const widgetsIn = (of: Y.XmlFragment): Y.XmlElement[] => of.toArray().flatMap((child) => (child instanceof Y.XmlElement ? (child.nodeName === 'widget' ? [child] : widgetsIn(child)) : []));
const reads = (code: string): boolean => { try { return isBoard(code) && Boolean(boardFrom(code)); } catch { return false; } };

/** Gives each board in `doc` whose map says another than its picture there the picture of the map. `doc` is a copy that nothing is kept of. */
export async function pictureBoards(widgets: Widgets, doc: Y.Doc, text: Y.XmlFragment): Promise<void> {
  if (!widgets.able) return;
  const all = await Promise.all(widgetsIn(text).map(async (node) => {
    const name = widgetName(String(node.getAttribute('src'))) ?? '';
    return { node, name, code: name ? await widgets.code(name) ?? '' : '' };
  }));
  const boards = all.filter(({ code }) => reads(code));
  for (const [index, id] of boardIds(boards, begunIn(doc)).entries()) {
    const { node, code } = boards[index]!;
    const map = doc.getMap(liveName(id));
    if (!readLive(map)) continue;
    const pictured = { ...boardFrom(code), id };
    const held = { ...doc.transact(() => joinLive(map, boardCode(pictured))), id };
    const { added, removed, changed } = boardChanges(pictured, held);
    if (added.length || removed.length || changed.length) node.setAttribute('src', (await widgets.make(boardCode(held), String(node.getAttribute('title') ?? ''))).src);
  }
}
