// How what is chosen looks and where it stands, in figures and colours: at the
// right, as other places for drawing have it.

import { NumberInput } from '@astryxdesign/core/NumberInput';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { gradientOf, type Looks } from '#widgets/board-looks.ts';
import type { Area, Item, Node } from '#widgets/board.ts';
import { Button, Colour, Pop } from '../ui/ui.tsx';
import { stay } from './Pick.tsx';
import { wordsIn } from './Writing.tsx';

/** What of a thing can be changed here. Undefined takes back what was said of it. */
export type Change = Partial<Pick<Node, 'x' | 'y' | 'w' | 'h'>> & { [Key in keyof Looks]?: Looks[Key] | undefined };

/** A colour in whatever way it was written, as `#rrggbb`, by having it painted. */
function hexOf(colour: string, among: Element): string {
  const probe = document.createElement('i');
  probe.style.color = colour;
  among.append(probe);
  const said = getComputedStyle(probe).color;
  probe.remove();
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
  pen.fillStyle = said;
  pen.fillRect(0, 0, 1, 1);
  return `#${[...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}

/** What a thing is painted with as it is drawn, where nothing was said of it. */
function drawnWith(drawn: Element | null, what: 'fill' | 'stroke' | 'color'): string {
  const root = drawn?.querySelector('.ink-part')?.firstElementChild;
  if (!root) return what === 'fill' ? 'none' : 'var(--ink-3)';
  const outline = root.querySelector('svg > path');
  const said = getComputedStyle(what === 'color' ? wordsIn(root) ?? root : outline ?? root);
  const paint = what === 'color' ? said.color : what === 'fill' ? (outline ? said.fill : said.backgroundColor) : outline ? said.stroke : Number.parseFloat(said.borderTopWidth) ? said.borderTopColor : 'none';
  // While they are written on, the words below are not seen.
  if (what === 'color' && paint === 'rgba(0, 0, 0, 0)') return 'var(--ink)';
  return paint === 'rgba(0, 0, 0, 0)' || paint.startsWith('url') ? 'none' : paint;
}

function Figure({ label, value, least, most, step = 1, units, onChange }: { label: string; value: number | null; least: number; most: number; step?: number; units?: string; onChange: (value: number) => void }) {
  return (
    <NumberInput
      size="sm" label={label} min={least} max={most} step={step} {...(units ? { units } : {})}
      value={value === null ? null : Math.round(value * 100) / 100}
      onChange={(next: number | null) => { if (next !== null && Number.isFinite(next)) onChange(Math.max(least, Math.min(most, next))); }}
      onKeyDown={(event: React.KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); event.currentTarget.blur(); } }}
    />
  );
}

/** One of a few, all of them in sight. */
function Choose({ label, value, options, onChange }: { label: string; value: string; options: [value: string, said: string][]; onChange: (value: string) => void }) {
  return <SegmentedControl size="sm" layout="fill" label={label} value={value} onChange={onChange}>{options.map(([one, said]) => <SegmentedControlItem key={one} value={one} label={said} />)}</SegmentedControl>;
}

function Paint({ label, value, none, among, onChange }: { label: string; value: string; none: boolean; among: Element; onChange: (value: string) => void }) {
  const mixed = gradientOf(value) !== null;
  return (
    <div className="ink-figure">
      <span>{label}</span>
      <Pop label={label} placement="left-start" className="ink-paint" button={(props) => <button type="button" className="ink-dye" aria-label={label} data-none={value === 'none' || undefined} style={{ background: value === 'none' ? undefined : value }} {...props} />}>
        {() => (
          <>
            <Colour value={value === 'none' || mixed ? '#8a8a8a' : hexOf(value, among)} onChange={onChange} />
            {none && <Button onClick={() => onChange('none')}>{t('None')}</Button>}
          </>
        )}
      </Pop>
    </div>
  );
}

/** The words of these are their own, and can be set as any words are. */
const WORDED: ReadonlySet<string> = new Set(['text', 'heading', 'box', 'oval', 'rect', 'rounded', 'terminal', 'ellipse', 'diamond', 'parallelogram', 'hexagon', 'cylinder', 'document', 'note', 'card', 'callout']);

/** `items`: what is chosen. `area`: what several take up together. `drawn`: the first of them on the stage. */
export function Inspect({ items, area, drawn, stage, onArea, onChange }: { items: Item[]; area: Area | null; drawn: Element | null; stage: Element; onArea: (to: Area, run: string) => void; onChange: (change: Change, run: string) => void }) {
  const [first] = items as [Item];
  const line = first.kind === 'line' ? first : null;
  const node = first as Node;
  const nodes = items.every((item) => item.kind !== 'line');
  const one = items.length === 1 && nodes;
  const set = (change: Change) => onChange(change, Object.keys(change).join(' '));
  const worded = nodes && items.every((item) => WORDED.has(item.kind));
  const plain = nodes && items.every((item) => item.kind === 'text' || item.kind === 'heading');
  const figures = drawn?.querySelector('.ink-part')?.firstElementChild;
  const words = figures && getComputedStyle(wordsIn(figures) ?? figures);
  const outline = figures?.querySelector('svg > path');
  const wide = first.strokeWidth ?? (line ? 1.5 : outline ? Number.parseFloat(getComputedStyle(outline).strokeWidth) : figures ? Number.parseFloat(getComputedStyle(figures).borderTopWidth) : 0);
  return (
    <div className="hand-bar ink-inspect" role="group" aria-label={t('Look')} onMouseDown={(event) => { if (!(event.target as Element).closest('input')) stay(event); }}>
      {one && (
        <div className="ink-figures">
          <Figure label="X" value={node.x} least={-100_000} most={100_000} onChange={(x) => set({ x })} />
          <Figure label="Y" value={node.y} least={-100_000} most={100_000} onChange={(y) => set({ y })} />
          <Figure label={t('W@size')} value={node.w} least={1} most={20_000} onChange={(w) => set({ w })} />
          <Figure label={t('H@size')} value={node.h} least={1} most={20_000} onChange={(h) => set({ h })} />
          <Figure label={t('Rotation')} value={node.rotate ?? 0} least={-360} most={360} units="°" onChange={(rotate) => set({ rotate: rotate || undefined })} />
          {['box', 'rect', 'rounded', 'card', 'image', 'note'].includes(first.kind) && <Figure label={t('Corner')} value={node.radius ?? (figures ? Number.parseFloat(getComputedStyle(figures).borderTopLeftRadius) || 0 : 0)} least={0} most={1000} onChange={(radius) => set({ radius })} />}
        </div>
      )}
      {area && (
        <div className="ink-figures">
          <Figure label="X" value={area.x} least={-100_000} most={100_000} onChange={(x) => onArea({ ...area, x }, 'x')} />
          <Figure label="Y" value={area.y} least={-100_000} most={100_000} onChange={(y) => onArea({ ...area, y }, 'y')} />
          <Figure label={t('W@size')} value={area.w} least={1} most={20_000} onChange={(w) => onArea({ ...area, w, h: (area.h * w) / area.w }, 'w')} />
          <Figure label={t('H@size')} value={area.h} least={1} most={20_000} onChange={(h) => onArea({ ...area, h, w: (area.w * h) / area.h }, 'h')} />
        </div>
      )}
      <div className="ink-figures">
        {nodes && !plain && <Paint label={t('Fill')} value={node.fill ?? drawnWith(drawn, 'fill')} none among={stage} onChange={(fill) => set({ fill })} />}
        {!plain && <Paint label={t('Stroke')} value={first.stroke ?? (line ? 'var(--ink-3)' : drawnWith(drawn, 'stroke'))} none={nodes} among={stage} onChange={(stroke) => set({ stroke })} />}
        {!plain && <Figure label={t('Thickness')} value={wide} least={0} most={200} step={0.5} onChange={(strokeWidth) => set({ strokeWidth })} />}
        <Figure label={t('Opacity')} value={Math.round((first.opacity ?? 1) * 100)} least={0} most={100} step={5} units="%" onChange={(share) => set({ opacity: share === 100 ? undefined : share / 100 })} />
      </div>
      {worded && words && (
        <>
          <div className="ink-figures">
            <Paint label={t('Text colour')} value={node.color ?? drawnWith(drawn, 'color')} none={false} among={stage} onChange={(color) => set({ color })} />
            <Figure label={t('Text size')} value={node.fontSize ?? Number.parseFloat(words.fontSize)} least={1} most={1000} onChange={(fontSize) => set({ fontSize })} />
          </div>
          <Choose label={t('Weight')} value={(node.fontWeight ?? Number(words.fontWeight)) >= 600 ? 'bold' : 'plain'} options={[['plain', t('Regular')], ['bold', t('Bold')]]} onChange={(weight) => set({ fontWeight: weight === 'bold' ? 700 : 400 })} />
          <Choose label={t('Align')} value={node.align ?? (words.textAlign === 'center' ? 'center' : 'left')} options={[['left', t('Left')], ['center', t('Centre')], ['right', t('Right')]]} onChange={(align) => set({ align: align as NonNullable<Looks['align']> })} />
        </>
      )}
    </div>
  );
}
