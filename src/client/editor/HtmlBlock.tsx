import type { NodeViewProps } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import * as React from 'react';

import { HtmlBlockNode } from '../../shared/text/nodes.ts';
import { cleanHtml } from './clean.ts';

/** Ghost tiles a row by each picture's own ratio, and draws its video player with a script. */
function settleCards(root: HTMLElement): void {
  for (const image of root.querySelectorAll<HTMLImageElement>('.kg-gallery-image img')) {
    const width = Number(image.getAttribute('width'));
    const height = Number(image.getAttribute('height'));
    const cell = image.closest<HTMLElement>('.kg-gallery-image');
    if (cell && width > 0 && height > 0) cell.style.flex = `${width / height} 1 0`;
  }
  for (const video of root.querySelectorAll<HTMLVideoElement>('video')) {
    video.controls = true;
    video.preload = 'metadata';
  }
  root.querySelectorAll('.kg-video-overlay, .kg-video-player-container').forEach((chrome) => chrome.remove());
}

function HtmlView({ node, selected }: NodeViewProps) {
  const root = React.useRef<HTMLDivElement>(null);
  const source = node.attrs.html as string;
  const html = React.useMemo(() => cleanHtml(source), [source]);
  React.useEffect(() => { if (root.current) settleCards(root.current); }, [html]);
  return (
    <NodeViewWrapper className="ed-block ed-html" data-selected={selected ? '' : undefined}>
      {html.trim()
        ? <div ref={root} className="ed-html-body" dangerouslySetInnerHTML={{ __html: html }} />
        : <pre>{source}</pre>}
      {selected && <p className="ed-html-hint">导入时带来的卡片，照原样保留和发布</p>}
    </NodeViewWrapper>
  );
}

export const HtmlBlock = HtmlBlockNode.extend({
  addNodeView() {
    return ReactNodeViewRenderer(HtmlView);
  },
});
