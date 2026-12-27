// In a text that is being looked over, a board that was changed says in words,
// over its picture, what on it is other than it was. The picture marks the same
// (widgets/parts/board.ts).

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { widgetName } from '#core/shared/text/widgets.ts';
import { boardSaid, type BoardChange } from '#widgets/board-said.ts';
import { boardFrom, isBoard } from '#widgets/board.ts';
import { api } from '../api.ts';

/** As many as are read before deciding. */
const MOST = 20;

function row({ kind, words, was, on, to }: BoardChange): HTMLElement {
  const item = document.createElement('li');
  const part = (tag: 'ins' | 'del' | 'span', said: string) => { const element = document.createElement(tag); element.textContent = said; item.append(element, ' '); };
  if (kind === 'added') part('ins', `+ ${words}`);
  else if (kind === 'removed') part('del', `− ${words}`);
  else if (was !== undefined) { part('del', was); part('ins', `→ ${words}`); }
  else part('span', kind === 'moved' ? `↔ ${words}` : words);
  if (to !== undefined) part('span', `· ${on!} → ${to}`);
  else if (on !== undefined && on !== words) part('span', `· ${on}`);
  item.dataset.change = kind;
  return item;
}

/** For a widget that another stands in place of. `gone`: said where the two are no boards. */
export const changedWidget = (was: ProseMirrorNode, now: ProseMirrorNode, gone: () => string): HTMLElement => changedBoard(String(was.attrs.src), String(now.attrs.src), gone);

function changedBoard(before: string, after: string, gone: () => string): HTMLElement {
  const box = document.createElement('div');
  const list = document.createElement('ul');
  list.className = 'board-changes';
  box.append(list);
  const read = async (src: string) => {
    const code = await api.widgetCode(widgetName(src)!);
    return isBoard(code) ? boardFrom(code) : null;
  };
  // As any block that is gone, the line through it and all.
  const plain = () => { const said = document.createElement('p'); said.textContent = gone(); box.className = 'ed-cut-block'; box.replaceChildren(said); };
  Promise.all([read(before), read(after)]).then(([was, is]) => {
    if (!was || !is) return plain();
    const changes = boardSaid(was, is);
    // Nothing that has a name: the picture alone says it.
    if (!changes.length) return box.replaceChildren();
    list.replaceChildren(...changes.slice(0, MOST).map(row));
    if (changes.length > MOST) { const more = document.createElement('li'); more.textContent = `+${changes.length - MOST}`; list.append(more); }
    return undefined;
  }).catch(plain);
  return box;
}
