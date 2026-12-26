// What a text needs besides its words before it can be drawn as tall as it is:
// how high its widgets and its cover are, and what draws its formulas. Without
// them all that stands under those would be pushed away a moment later.

import * as React from 'react';
import * as Y from 'yjs';

import { widgetName } from '#core/shared/text/widgets.ts';
import { shapeKnown, shapeOf } from '../ui/Img.tsx';
import { roomKnown } from '../widgets.ts';
import { mathsHere } from './maths.ts';

/** Longer than that nobody waits for it. */
export const MOST_MS = 1000;
const FORMULAS = new Set(['math', 'equation']);

function needs(doc: Y.Doc, mine: boolean, cover: string): Promise<unknown>[] {
  const all = new Set<Promise<unknown>>();
  if (cover && !shapeOf(cover)) all.add(shapeKnown(cover));
  for (const node of doc.getXmlFragment('default').createTreeWalker((one) => one instanceof Y.XmlElement)) {
    const { nodeName } = node as Y.XmlElement;
    const name = nodeName === 'widget' ? widgetName(String((node as Y.XmlElement).getAttribute('src') ?? '')) : null;
    const on = name ? roomKnown(name, mine) : FORMULAS.has(nodeName) ? mathsHere() : null;
    if (on) all.add(on);
  }
  return [...all];
}

/** Whether all of it is here. `mine`: whoever is here may write in it. `cover`: its address, or nothing. */
export function useWhole(doc: Y.Doc | undefined, mine: boolean, cover: string): boolean {
  const [whole, setWhole] = React.useState<Y.Doc | null>(null);
  React.useLayoutEffect(() => {
    if (!doc) return undefined;
    const waits = needs(doc, mine, cover);
    if (!waits.length) { setWhole(doc); return undefined; }
    let here = true;
    const done = () => { if (here) setWhole(doc); };
    const timer = window.setTimeout(done, MOST_MS);
    void Promise.allSettled(waits).then(done);
    return () => { here = false; window.clearTimeout(timer); };
  }, [doc, mine, cover]);
  return doc !== undefined && whole === doc;
}
