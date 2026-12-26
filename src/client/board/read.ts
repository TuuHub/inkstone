// A drawing made as SVG, read as things on a board that can be taken hold of one by one.

import type { convertToExcalidrawElements } from '@excalidraw/excalidraw';
import { build } from './read-build.ts';
import { lookAt } from './read-marks.ts';
import { stage } from './read-stage.ts';

export type Skeleton = NonNullable<Parameters<typeof convertToExcalidrawElements>[0]>[number];

/** A picture that stayed a picture, as the board keeps its files. */
export interface Kept { id: string; mimeType: 'image/svg+xml' | 'image/png' | 'image/jpeg' | 'image/webp'; dataURL: string; created: number }

export interface Read {
  /** In the order they are drawn: what comes later lies on top. */
  elements: Skeleton[];
  files: Record<string, Kept>;
  /** What could not be carried over, one short English word for each kind, such as "gradient". */
  lost: string[];
}

/** Needs a browser, which lays the drawing out to say where everything is. Runs nothing that is in it. */
export function readSvg(svg: string): Read {
  const lost = new Set<string>();
  const laid = stage(svg, lost);
  try {
    const { marks, canvas } = lookAt(laid, lost);
    return { ...build(marks, canvas, lost), lost: [...lost] };
  } finally {
    laid.close();
  }
}
