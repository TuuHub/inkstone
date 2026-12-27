// A board, shown to a reader: all of it, as large as the text is wide at most,
// and what runs on it can be used. Nothing on it can be moved here.

import { Graph } from '@antv/x6';

import INTER from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2' with { type: 'dataurl' };
import PARTS from '../../ui/src/parts.css' with { type: 'text' };
import TOKENS from '../../ui/src/tokens.css' with { type: 'text' };
import { around, BOARD_CSS, draw, shapes } from '../src/board-draw.ts';
import type { Board } from '../src/board.ts';

const { __board: board, __pages: pages = {} } = window as unknown as { __board: Board; __pages?: Record<string, string> };
const root = document.documentElement;
const MARGIN = 16;

const style = document.createElement('style');
// The interface's own colours, letters and parts, which a frame of its own has none of.
style.textContent = `${TOKENS}\n${PARTS}\n.inkboard .x6-graph{touch-action:auto}\n@font-face{font-family:'Inter Variable';src:url(${INTER}) format('woff2');font-weight:100 900}\n${BOARD_CSS}`;
document.head.append(style);
const box = document.querySelector<HTMLElement>('.inkboard')!;

const frames = new Set<HTMLIFrameElement>();
const theme = (frame: HTMLIFrameElement) => frame.contentWindow?.postMessage({ type: 'inkstone-widget', theme: root.dataset.theme }, '*');
shapes({ parts: board.parts, fill: (place, item) => {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.title = item.text ?? '';
  frame.srcdoc = pages[item.id] ?? '';
  frames.add(frame);
  place.append(frame);
} });
// What runs on it says when it can be told whether to be light or dark.
addEventListener('message', ({ source, data }: MessageEvent<{ type?: string; is?: string } | null>) => {
  const from = [...frames].find((frame) => frame.contentWindow === source);
  if (from && data?.type === 'inkstone-widget' && data.is === 'here') theme(from);
});

const canvas = document.createElement('div');
box.append(canvas);
const graph = new Graph({ container: canvas, async: false, interacting: false, preventDefaultBlankAction: false, preventDefaultMouseDown: false, preventDefaultContextMenu: false });
void (async () => {
  // The words are measured to be broken into lines, so the letters have to be here first.
  const words = board.items.map((item) => item.text ?? '').join('');
  await Promise.all([document.fonts.load("450 14px 'Inter Variable'"), document.fonts.load("450 14px 'Chinese Fitted'", words)]).catch(() => undefined);
  draw(graph, board.items);

  /** All of it in sight: made smaller where it is wider than the page, never larger. */
  function fit() {
    // Where the things are, and also where the lines go around them and their words stand.
    const [things, drawn] = [around(board.items, board.parts), graph.getContentArea({ useCellGeometry: false })];
    const [x, y] = [Math.min(things.x, drawn.x), Math.min(things.y, drawn.y)];
    const all = { x, y, width: Math.max(things.x + things.width, drawn.x + drawn.width) - x, height: Math.max(things.y + things.height, drawn.y + drawn.height) - y };
    const width = innerWidth;
    const scale = Math.min(1, (width - MARGIN * 2) / Math.max(1, all.width));
    const height = Math.ceil(all.height * scale + MARGIN * 2);
    graph.resize(width, height);
    graph.zoomTo(scale);
    graph.translate((width - all.width * scale) / 2 - all.x * scale, MARGIN - all.y * scale);
  }
  fit();
  let wide = innerWidth;
  const again = () => { if (innerWidth !== wide) { wide = innerWidth; fit(); } };
  addEventListener('resize', again);
  // One that is only looked at, to know how tall it is at each width, is told of no new size by a browser.
  if (new URLSearchParams(location.hash.slice(1)).has('measure')) setInterval(again, 4);

  const light = () => { for (const frame of frames) theme(frame); };
  light();
  new MutationObserver(light).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
})();
