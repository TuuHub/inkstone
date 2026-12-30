// What can be done with what is chosen, in a bar beside it: over it, under it
// where there is no room above, and never on it.

import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { chartRead, PLOTS, type Plot } from '#widgets/board-kinds/charts.ts';
import { isTicked } from '#widgets/board-rows.ts';
import { isFree, TONES, type Align, type Board, type Item, type Tone } from '#widgets/board.ts';
import { Menu, Pop } from '../ui/ui.tsx';
import { plotNames, SHAPES } from './kinds.ts';
import { Tool } from './parts.tsx';
import { Choice } from './Shelf.tsx';

/** What is chosen. `left` to `bottom`: what on the stage the bar keeps off. */
export interface Picked {
  ids: string[];
  items: Item[];
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** Where it is one html thing, its id. */
  html: string | null;
  copies: boolean;
  /** How many of them are no lines. */
  things: number;
  /** All of them are outlines, which can be made into one another. */
  shapes: boolean;
  /** The words of one that is a chart or a list, which say what it looks like. */
  words: { chart?: string; list?: string };
  /** All of them are lines, and how the first is drawn. */
  line: { dashed: boolean; head: boolean } | null;
}

/** Between the bar and what it is about: the dots it is sized by stand in it. */
const GAP = 14;
const tones = (): Record<Tone | 'none', string> => ({ none: t('White'), gray: t('Gray'), blue: t('Blue'), green: t('Green'), yellow: t('Yellow'), orange: t('Orange'), red: t('Red') });
const aligns = (): [Align, string][] => [
  ['left', t('Align left')], ['centre', t('Align centre')], ['right', t('Align right')],
  ['top', t('Align top')], ['middle', t('Align middle')], ['bottom', t('Align bottom')],
  ['across', t('Space across')], ['down', t('Space down')],
];

/** A bar over the canvas does not take the keys from it: its buttons come and go, and the keys would go with them. */
export const stay = (event: React.MouseEvent) => event.preventDefault();

export function Pick({ picked, stage, parts, onTone, onCode, onInside, onShape, onPlot, onBoxes, onLine, onAlign, onGroup, onAgain, onFront, onRemove }: {
  picked: Picked;
  stage: HTMLElement;
  parts: Board['parts'];
  onTone: (tone: Tone | 'none') => void;
  onCode: () => void;
  onInside: () => void;
  onShape: (kind: string) => void;
  onPlot: (type: Plot) => void;
  onBoxes: (on: boolean) => void;
  onLine: (change: { dashed?: boolean; head?: boolean }) => void;
  onAlign: (how: Align) => void;
  onGroup: () => void;
  onAgain: () => void;
  onFront: () => void;
  onRemove: () => void;
}) {
  const bar = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const at = bar.current!;
    const [w, h] = [at.offsetWidth, at.offsetHeight];
    const above = picked.top - h - GAP;
    const below = picked.bottom + GAP;
    // How far in the bar at the side reaches, where the two would meet.
    const least = stage.clientWidth <= 640 ? Number.parseFloat(getComputedStyle(at).getPropertyValue('--hand-side')) : 8;
    const top = above >= 8 ? above : below + h <= stage.clientHeight - 8 ? below : 8;
    // Nor under the panel with its figures, which lies over the canvas at the other side.
    const panel = at.parentElement!.querySelector<HTMLElement>(':scope > .ink-inspect');
    const most = panel?.offsetWidth && top < panel.offsetTop + panel.offsetHeight + 8 ? panel.offsetLeft : stage.clientWidth;
    at.style.left = `${Math.round(Math.max(least, Math.min(most - w - 8, (picked.left + picked.right - w) / 2)))}px`;
    at.style.top = `${Math.round(top)}px`;
  });
  const several = picked.things > 1;
  const { chart, list } = picked.words;
  // What is drawn free has its colours by itself, but for a box that has none of its own.
  const toned = picked.items.some((item) => !isFree(item) || ((item.kind === 'box' || item.kind === 'oval') && item.fill === undefined));
  return (
    <div ref={bar} className="hand-bar hand-pick" role="toolbar" aria-label={t('Board')} onMouseDown={stay}>
      {toned && (['none', ...TONES] as const).map((one) => <button key={one} type="button" className={`swatch ink-swatch tone-${one}`} aria-label={tones()[one]} data-tip={tones()[one]} onClick={() => onTone(one)} />)}
      {picked.html && <Tool icon="code" label={t('Code')} onClick={onCode} />}
      {picked.html && <Tool icon="brush" label={t('Change on screen')} onClick={onInside} />}
      {picked.shapes && (
        <Pop label={t('Shape@hand')} className="ink-shelf" button={(props) => <Tool icon="diamond" label={t('Shape@hand')} {...props} />}>
          {(close) => <div className="inkboard">{SHAPES.map((kind) => <Choice key={kind} kind={kind} parts={parts} onPick={() => { close(); onShape(kind); }} />)}</div>}
        </Pop>
      )}
      {chart !== undefined && (
        <Pop label={t('Chart')} button={(props) => <Tool icon="chart" label={t('Chart')} {...props} />}>
          {(close) => <Menu items={PLOTS.map((type) => ({ id: type, label: plotNames()[type], checked: chartRead(chart).type === type, run: () => onPlot(type) }))} onDone={close} />}
        </Pop>
      )}
      {list !== undefined && <Tool icon="task" label={t('Checkboxes')} pressed={isTicked('list', list)} onClick={() => onBoxes(!isTicked('list', list))} />}
      {picked.line && <Tool icon="dashed" label={t('Dashed line')} pressed={picked.line.dashed} onClick={() => onLine({ dashed: !picked.line!.dashed })} />}
      {picked.line && <Tool icon="arrow" label={t('Arrow')} pressed={picked.line.head} onClick={() => onLine({ head: !picked.line!.head })} />}
      {several && (
        <Pop label={t('Align')} button={(props) => <Tool icon="align" label={t('Align')} {...props} />}>
          {(close) => <Menu items={aligns().filter(([how]) => picked.things > 2 || (how !== 'across' && how !== 'down')).map(([how, label]) => ({ id: how, label, run: () => onAlign(how) }))} onDone={close} />}
        </Pop>
      )}
      {picked.ids.length > 1 && <Tool icon="group" label={t('Group')} pressed={picked.items.every((item) => item.group !== undefined && item.group === picked.items[0]!.group)} onClick={onGroup} />}
      {picked.copies && <Tool icon="copy" label={t('Duplicate')} onClick={onAgain} />}
      <Tool icon="up" label={t('Bring to front')} onClick={onFront} />
      <Tool icon="trash" label={t('Delete')} onClick={onRemove} />
    </div>
  );
}
