// What a table can be asked to do, at the edge of the row and the column the
// pointer is in. A press picks the whole of it and opens what there is to do.

import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { CellSelection, TableMap } from '@tiptap/pm/tables';
import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { composing, Hang, Menu, useLatest, type MenuItem } from '../../ui/ui.tsx';
import { nameFor, paperOf } from '../maths.ts';

interface Box { left: number; top: number; width: number; height: number }
interface Spot { table: HTMLElement; on: HTMLElement; row: number; col: number; box: Box; cell: Box; lastRow: boolean; lastCol: boolean }

const AWAY_MS = 180;

function Line({ anchor, value, onSave, onClose }: { anchor: HTMLElement; value: string; onSave: (value: string) => void; onClose: () => void }) {
  const [draft, setDraft] = React.useState(value);
  const done = () => { if (draft.trim() !== value) onSave(draft.trim()); onClose(); };
  return (
    <Hang anchor={anchor} placement="top-start" label={t('Table caption')} className="ed-ask" onClose={done}>
      <input
        autoFocus
        value={draft}
        placeholder={t('Table caption')}
        aria-label={t('Table caption')}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (composing(event)) return;
          if (event.key === 'Enter') { event.preventDefault(); done(); }
          if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
        }}
      />
    </Hang>
  );
}

export function Tables({ editor, host }: { editor: Editor; host: React.RefObject<HTMLElement | null> }) {
  const [spot, setSpot] = React.useState<Spot | null>(null);
  const [menu, setMenu] = React.useState<{ of: 'row' | 'col'; anchor: HTMLElement } | null>(null);
  /** While the caption is asked for, the table stays the one it is for. */
  const [asking, setAsking] = React.useState(false);
  const away = React.useRef(0);

  /** Where the table begins in the text, and its grid. */
  const gridOf = (table: HTMLElement) => {
    const { doc } = editor.state;
    const $pos = doc.resolve(editor.view.posAtDOM(table.querySelector('tr')!, 0));
    for (let depth = $pos.depth; depth > 0; depth -= 1) {
      const node = $pos.node(depth);
      if (node.type.name === 'table') return { start: $pos.start(depth), node, map: TableMap.get(node) };
    }
    return null;
  };

  const leave = () => { setSpot(null); setMenu(null); };

  const look = useLatest((cell: HTMLElement | null) => {
    if (asking) return;
    const table = cell?.closest<HTMLElement>('table');
    const grid = table && host.current && editor.view.dom.contains(table) ? gridOf(table) : null;
    if (!cell || !table || !grid) { leave(); return; }
    const at = editor.view.posAtDOM(cell, 0);
    const $cell = editor.state.doc.resolve(at);
    let depth = $cell.depth;
    while (depth > 0 && !/^table(?:Cell|Header)$/u.test($cell.node(depth).type.name)) depth -= 1;
    if (!depth) return;
    const place = grid.map.findCell($cell.before(depth) - grid.start);
    const home = host.current!.getBoundingClientRect();
    const boxOf = (element: Element): Box => { const { left, top, width, height } = element.getBoundingClientRect(); return { left: left - home.left, top: top - home.top, width, height }; };
    // The caption stands in the table's own box, over the rows.
    const [whole, first] = [boxOf(table), boxOf(table.querySelector('tr')!)];
    setSpot({ table, on: cell, row: place.top, col: place.left, box: { ...whole, top: first.top, height: whole.top + whole.height - first.top }, cell: boxOf(cell), lastRow: place.bottom === grid.map.height, lastCol: place.right === grid.map.width });
  });

  /** The pointer is over another cell, or over none. An open menu stays with the one it was opened for. */
  const point = useLatest((cell: HTMLElement | null) => { if (!menu) look(cell); });

  // A finger has no hovering: the cell being written in, then.
  const written = useLatest(() => {
    if (asking) return;
    // Somebody else may be writing above it.
    if (menu || !matchMedia('(pointer: coarse)').matches) { if (spot) look(spot.on.isConnected ? spot.on : null); return; }
    const { node } = editor.view.domAtPos(editor.state.selection.from);
    look(editor.isFocused ? (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('td, th') ?? null : null);
  });

  React.useEffect(() => {
    const element = host.current!;
    const over = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const target = event.target as Element;
      if (target.closest('.ed-table-tools')) { window.clearTimeout(away.current); return; }
      const cell = target.closest<HTMLElement>('.prose td, .prose th');
      if (cell) { window.clearTimeout(away.current); point(cell); return; }
      window.clearTimeout(away.current);
      away.current = window.setTimeout(() => point(null), AWAY_MS);
    };
    const out = (event: PointerEvent) => { if (event.pointerType !== 'mouse') return; window.clearTimeout(away.current); away.current = window.setTimeout(() => point(null), AWAY_MS); };
    // What stands over a table is no part of any cell.
    const press = (event: MouseEvent) => {
      const table = event.target as HTMLElement;
      if (!table.matches('.prose table[data-caption], .prose table[data-numbered]') || !editor.isEditable || event.clientY > table.querySelector('tr')!.getBoundingClientRect().top) return;
      look(table.querySelector<HTMLElement>('th, td'));
      setAsking(true);
    };
    element.addEventListener('click', press);
    element.addEventListener('pointermove', over);
    element.addEventListener('pointerleave', out);
    editor.on('selectionUpdate', written);
    editor.on('update', written);
    editor.on('focus', written);
    return () => {
      window.clearTimeout(away.current);
      element.removeEventListener('click', press);
      element.removeEventListener('pointermove', over);
      element.removeEventListener('pointerleave', out);
      editor.off('selectionUpdate', written);
      editor.off('update', written);
      editor.off('focus', written);
    };
  }, [editor, host, look, point, written]);

  if (!spot || !spot.table.isConnected) return null;
  const grid = gridOf(spot.table);
  if (!grid) return null;
  const { start, map, node } = grid;
  const [row, col] = [Math.min(spot.row, map.height - 1), Math.min(spot.col, map.width - 1)];
  const cellAt = (r: number, c: number) => start + map.map[r * map.width + c]!;

  const pick = (of: 'row' | 'col') => {
    const $cell = editor.state.doc.resolve(cellAt(row, col));
    editor.view.dispatch(editor.state.tr.setSelection((of === 'row' ? CellSelection.rowSelection($cell) : CellSelection.colSelection($cell)) as never));
  };
  const close = () => {
    setMenu(null);
    // Back to a caret, if the cells are still picked.
    if (editor.state.selection instanceof CellSelection) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(editor.state.selection.$anchorCell, 1)));
    editor.view.focus();
  };
  const add = (of: 'row' | 'col') => {
    const [r, c] = of === 'row' ? [map.height - 1, col] : [row, map.width - 1];
    const chain = editor.chain().setTextSelection(cellAt(r, c) + 2);
    (of === 'row' ? chain.addRowAfter() : chain.addColumnAfter()).goToNextCell().run();
    editor.view.focus();
    requestAnimationFrame(() => { if (spot.table.isConnected) look(spot.table.querySelector(of === 'row' ? 'tr:last-child > *' : 'tr > :last-child')); });
  };

  const align = node.child(row).maybeChild(col)?.attrs.align as string | null | undefined ?? null;
  const headed = node.firstChild?.firstChild?.type.name === 'tableHeader';
  const run = (work: (chain: ReturnType<Editor['chain']>) => { run: () => boolean }) => () => { work(editor.chain()).run(); setSpot(null); };
  const items: MenuItem[] = menu?.of === 'col' ? [
    { id: 'left', label: t('Align left'), icon: 'start', checked: !align, run: run((chain) => chain.setCellAttribute('align', null)) },
    { id: 'center', label: t('Align centre'), icon: 'center', checked: align === 'center', run: run((chain) => chain.setCellAttribute('align', 'center')) },
    { id: 'right', label: t('Align right'), icon: 'end', checked: align === 'right', run: run((chain) => chain.setCellAttribute('align', 'right')) },
    { id: 'before', label: t('Add column left'), icon: 'plus', apart: true, run: run((chain) => chain.addColumnBefore()) },
    { id: 'after', label: t('Add column right'), icon: 'plus', run: run((chain) => chain.addColumnAfter()) },
    { id: 'cut', label: map.width > 1 ? t('Delete column') : t('Delete table'), icon: 'trash', danger: true, apart: true, run: run((chain) => (map.width > 1 ? chain.deleteColumn() : chain.deleteTable())) },
  ] : [
    ...(row === 0 ? [{ id: 'head', label: t('Header row'), icon: 'check' as const, checked: headed, run: run((chain) => chain.toggleHeaderRow()) }] : []),
    ...(row === 0 ? [
      { id: 'caption', label: t('Table caption'), icon: 'letter' as const, run: () => setAsking(true) },
      { id: 'number', label: t('Number'), icon: 'number' as const, checked: Boolean(node.attrs.label), run: () => set({ label: node.attrs.label ? '' : nameFor('table', String(node.attrs.caption), paperOf(editor.state)) }) },
    ] : []),
    { id: 'before', label: t('Add row above'), icon: 'plus', apart: row === 0, run: run((chain) => chain.addRowBefore()) },
    { id: 'after', label: t('Add row below'), icon: 'plus', run: run((chain) => chain.addRowAfter()) },
    { id: 'cut', label: map.height > 1 ? t('Delete row') : t('Delete table'), icon: 'trash', danger: true, apart: true, run: run((chain) => (map.height > 1 ? chain.deleteRow() : chain.deleteTable())) },
    ...(map.height > 1 ? [{ id: 'all', label: t('Delete table'), icon: 'trash' as const, danger: true, run: run((chain) => chain.deleteTable()) }] : []),
  ];

  const set = (attrs: object) => { editor.view.dispatch(editor.state.tr.setNodeMarkup(start - 1, undefined, { ...node.attrs, ...attrs })); };

  const { box, cell } = spot;
  const right = Math.min(cell.left + cell.width, box.left + box.width);
  const handle = (of: 'row' | 'col', style: React.CSSProperties) => (
    <button
      type="button"
      className={`ed-table-handle ed-table-${of}`}
      style={style}
      aria-label={of === 'row' ? t('Row {n}', { n: row + 1 }) : t('Column {n}', { n: col + 1 })}
      aria-haspopup="menu"
      aria-expanded={menu?.of === of}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => { if (menu) { close(); return; } pick(of); setMenu({ of, anchor: event.currentTarget }); }}
    ><Icon name="more" /></button>
  );
  return (
    <div className="ed-table-tools">
      {handle('col', { left: (Math.max(cell.left, box.left) + right) / 2, top: box.top })}
      {handle('row', { left: box.left, top: cell.top + cell.height / 2 })}
      {(spot.lastCol || menu) && <button type="button" className="ed-table-add" data-of="col" style={{ left: box.left + box.width + 4, top: box.top, height: box.height }} aria-label={t('Add column')} onMouseDown={(event) => event.preventDefault()} onClick={() => add('col')}><Icon name="plus" small /></button>}
      {(spot.lastRow || menu) && <button type="button" className="ed-table-add" data-of="row" style={{ left: box.left, top: box.top + box.height + 4, width: box.width }} aria-label={t('Add row')} onMouseDown={(event) => event.preventDefault()} onClick={() => add('row')}><Icon name="plus" small /></button>}
      {menu && <Hang anchor={menu.anchor} label={menu.of === 'row' ? t('Row') : t('Column')} onClose={close}><Menu items={items} onDone={() => setMenu(null)} /></Hang>}
      {asking && <Line anchor={spot.table} value={String(node.attrs.caption)} onSave={(caption) => set({ caption })} onClose={() => { setAsking(false); editor.view.focus(); }} />}
    </div>
  );
}
