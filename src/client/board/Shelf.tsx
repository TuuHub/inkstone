// The components to choose from, each as it will be, which says what it is
// better than a name would. Pressed, one is put down; dragged with a mouse, it
// is put where it is let go.

import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { partHtml } from '#board/draw.ts';
import { GROUPS, sizeOf, type Board, type Group } from '#board/board.ts';
import { Hang, Segments } from '../ui/ui.tsx';
import { groupNames, nameFor, wordsFor } from './kinds.ts';

/** So far a pointer goes before a press is a drag. */
const SLOP = 5;

/** One of them, to be pressed. */
export function Choice({ kind, parts, onPick, onDrag }: { kind: string; parts: Board['parts']; onPick: () => void; onDrag?: (event: PointerEvent) => void }) {
  const name = kind === 'html' ? 'HTML' : nameFor(kind);
  const [w, h] = sizeOf(kind, parts);
  const [wide, high] = [Math.min(w, 200), Math.min(h, 160)];
  /** Stops waiting for a press to become a drag. */
  const waiting = React.useRef(() => {});
  React.useEffect(() => () => waiting.current(), []);
  const press = (event: React.PointerEvent) => {
    // A finger scrolls what these lie in.
    if (!onDrag || event.pointerType === 'touch' || event.button !== 0) return;
    const [x, y] = [event.clientX, event.clientY];
    const move = (next: PointerEvent) => {
      if (Math.hypot(next.clientX - x, next.clientY - y) < SLOP) return;
      stop();
      onDrag(next);
    };
    // A press that the system takes away is let go too.
    const stop = waiting.current = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', stop);
    addEventListener('pointercancel', stop);
  };
  return (
    <div className="ink-shelf-one">
      {kind === 'html'
        ? <span className="ink-shelf-code">{'</>'} HTML</span>
        // A large one is drawn smaller to begin with, so that its words can still be read.
        : <div inert style={{ width: wide, height: high, zoom: Math.min(1, 150 / wide, 104 / high) }} dangerouslySetInnerHTML={{ __html: partHtml({ kind, text: wordsFor(kind) ?? name, w: wide, h: high }, parts) }} />}
      <button type="button" aria-label={name} data-tip={name} draggable={false} onPointerDown={press} onClick={onPick} />
    </div>
  );
}

export function Shelf({ anchor, parts, group, onGroup, onClose, onPick, onDrag }: {
  anchor: HTMLElement;
  group: Group;
  onGroup: (group: Group) => void;
  parts: Board['parts'];
  onClose: () => void;
  onPick: (kind: string) => void;
  onDrag: (kind: string, event: PointerEvent) => void;
}) {
  return (
    <Hang anchor={anchor} placement="right-start" label={t('Add')} className="ink-shelf" onClose={onClose}>
      <Segments label={t('Add')} value={group} options={groupNames()} onChange={onGroup} />
      <div className="inkboard">
        {[...GROUPS[group], ...(group === 'content' ? [...Object.keys(parts ?? {}), 'html'] : [])].map((kind) => (
          // What asks for a file, for code or for an outline cannot be put down before it has it.
          <Choice key={kind} kind={kind} parts={parts} onPick={() => onPick(kind)} onDrag={kind === 'html' || kind === 'image' || kind === 'path' ? undefined : (event) => onDrag(kind, event)} />
        ))}
      </div>
    </Hang>
  );
}
