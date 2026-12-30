// What the components are called here, and what each is put down with.

import { t } from '#core/shared/words.ts';
import type { Plot } from '#widgets/board-kinds/charts.ts';
import { GROUPS, type Group, type Part } from '#widgets/board.ts';

const names = (): Record<Part, string> => ({
  box: t('Rectangle'), oval: t('Oval'), path: t('Vector'),
  card: t('Card'), button: t('Button'), tag: t('Tag'), list: t('List'), segments: t('Segments'), switch: t('Switch'), field: t('Field'),
  callout: t('Callout'), stat: t('Stat'), person: t('Person'), text: t('Text'), heading: t('Heading'), frame: t('Frame'),
  diamond: t('Diamond'),
  parallelogram: t('Parallelogram'), hexagon: t('Hexagon'), cylinder: t('Database'), document: t('Document'), actor: t('Actor'), note: t('Sticky note'),
  table: t('Table'), class: t('Class or entity'), code: t('Code'), formula: t('Formula'), quote: t('Quote'), qr: t('QR code'), image: t('Picture'),
  chart: t('Chart'), progress: t('Progress'),
  steps: t('Steps'), timeline: t('Timeline'), kanban: t('Column'), quadrant: t('Quadrant'),
});
export const groupNames = (): [Group, string][] => [['shapes', t('Shapes')], ['content', t('Content')], ['charts', t('Charts')], ['flows', t('Flows')], ['interface', t('Interface')]];
/** What one of these is put down with: the shape of what it reads, to be written over. */
const SAMPLES: Partial<Record<Part, string>> = {
  list: '\n1\n2', segments: 'A\nB\nC', table: 'A | B\n1 | 2\n3 | 4', class: 'User\n---\nid: int\n---\nsave()', code: 'js\nconst a = 1;', formula: 'E = mc^2',
  qr: 'https://example.com', chart: 'bars\nA: 3\nB: 5\nC: 4', steps: '1\n2\n3',
  timeline: '1 | A\n2 | B\n3 | C', quadrant: 'A\nB\nC\nD',
};
/** What one is called. One that the board brings goes by its own name, which may be any word. */
export const nameFor = (kind: string): string => (Object.hasOwn(names(), kind) ? names()[kind as Part] : kind);
/** The words one is put down with, to be written over. Lines of text stand empty until written. */
export function wordsFor(kind: string): string | undefined {
  const name = nameFor(kind);
  if (kind === 'text' || kind === 'heading' || kind === 'image') return undefined;
  if (kind === 'list') return `${name}${SAMPLES.list}`;
  if (kind === 'kanban') return `${name}\n1\n2`;
  if (kind === 'stat') return `0\n${name}`;
  if (kind === 'progress') return `${name}: 60`;
  return Object.hasOwn(SAMPLES, kind) ? SAMPLES[kind as Part] : name;
}

/** The outlines, any of which a thing that is one can be made into. A frame holds things and is none. */
export const SHAPES: readonly string[] = GROUPS.shapes.filter((kind) => kind !== 'frame' && kind !== 'path');

/** What a chart can be, by the name it has here. */
export const plotNames = (): Record<Plot, string> => ({
  bars: t('Bar chart'), stacked: t('Stacked bar chart'), rows: t('Horizontal bar chart'), line: t('Line chart'), area: t('Area chart'),
  pie: t('Pie chart'), funnel: t('Funnel'), radar: t('Radar chart'), scatter: t('Scatter plot'),
});
