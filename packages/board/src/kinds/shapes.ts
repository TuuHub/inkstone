import { lined, tint, TONED, type Draw } from './kind.ts';
import type { Shape } from '../board.ts';

/** A piece of an outline, stretched to whatever place it is given. What is filled closes itself; only what is said is drawn. */
const piece = (box: string, path: string) => `<svg viewBox="${box}" preserveAspectRatio="none" aria-hidden="true"><path d="${path}"/></svg>`;
/** One shape: what draws it, and the words on top. */
const shape = (name: string, drawn = ''): Draw => (_first, _rest, text) => `<div class="ink-shape ink-${name}">${drawn}${text ? `<p>${lined(text.split('\n'))}</p>` : ''}</div>`;
// Where the slanted ends keep their size at any width, `i` is the paper with the lines along its top and foot, and each end is a piece of its own.
const slanted = (name: string, left: string, right: string) => shape(`slanted ink-${name}`, `<i></i>${piece('0 0 1 2', left)}${piece('0 0 1 2', right)}`);

/** What flows and diagrams are made of. */
export const SHAPES: Record<Shape, Draw> = {
  box: shape('box'),
  oval: shape('oval'),
  diamond: shape('diamond', `<i></i>${piece('0 0 2 2', 'M1 0L2 1L1 2L0 1Z')}`),
  parallelogram: slanted('parallelogram', 'M1 0L0 2', 'M1 0L0 2'),
  hexagon: slanted('hexagon', 'M1 0L0 1L1 2', 'M0 0L1 1L0 2'),
  cylinder: shape('cylinder', `<i></i>${piece('0 0 2 2', 'M0 1A1 1 0 0 1 2 1A1 1 0 0 1 0 1Z')}${piece('0 0 2 1', 'M0 0A1 1 0 0 0 2 0')}`),
  // A wave and a half, so that it is lowest in the middle, where a line takes hold.
  document: shape('document', `<i></i>${piece('0 0 6 2', 'M0 0V1C.35.45.65 0 1 0C1.73 0 2.27 2 3 2S4.27 0 5 0C5.35 0 5.65.45 6 1V0')}`),
  // The arms are at half the height, where lines take hold at either side, and short of the sides of the box: a line stops
  // at the box, clear of the hand, and is not taken for more arm.
  actor: shape('actor', '<i></i><svg viewBox="0 0 40 56" aria-hidden="true"><circle cx="20" cy="10" r="9"/><path d="M4 28H36M20 19V38M8 56L20 38L32 56"/></svg>'),
  note: shape('note'),
};

export const SHAPES_CSS: string[] = [
  '.inkboard .ink-shape{--fill:var(--raise);--edge:var(--line-2);--half:calc(var(--hair) / 2);position:relative;display:flex;flex-direction:column;justify-content:center;padding:var(--space-2) var(--space-3);text-align:center}',
  `.inkboard ${TONED}>.ink-shape{--fill:${tint(8)};--edge:${tint(36)}}`,
  '.inkboard .ink-part .ink-shape>p{position:relative;min-width:0;color:var(--ink);overflow-wrap:anywhere;text-wrap:balance}',
  '.inkboard :is(.ink-box,.ink-oval){border:var(--hair) solid var(--edge);background:var(--fill)}',
  // The rounder it is, the further its words keep from its ends: up to those of a pill.
  '.inkboard .ink-box{padding-inline:max(var(--space-3),min(var(--own-radius,0px) / 2,var(--space-6),20%));border-radius:var(--radius-s)}',
  '.inkboard .ink-oval{border-radius:50%}',
  // With nothing to say it is as small as it was drawn.
  '.inkboard :is(.ink-box,.ink-oval):not(:has(>p)){min-height:0;padding:0}',
  // The words get a share of the width and of the height that lies inside the outline, and the shape is as tall as that takes.
  '.inkboard :is(.ink-oval,.ink-diamond):has(>p){display:grid;grid-template-columns:minmax(0,1fr);padding:0}',
  '.inkboard :is(.ink-oval,.ink-diamond)>p{grid-row:2;align-self:center;justify-self:center}',
  '.inkboard .ink-oval:has(>p){grid-template-rows:17fr 66fr 17fr}.inkboard .ink-oval>p{width:72%}',
  '.inkboard .ink-diamond{grid-template-rows:30fr 40fr 30fr}.inkboard .ink-diamond>p{width:58%}',
  '.inkboard .ink-shape>svg{position:absolute;overflow:visible;fill:var(--fill);stroke:var(--edge);stroke-width:var(--hair)}',
  '.inkboard .ink-shape>svg>*{vector-effect:non-scaling-stroke}',
  // An outline of SVG takes no gradient of CSS. Where one is said, the paper is cut to the outline and painted as that of a box is.
  '.inkboard :is(.ink-diamond,.ink-actor)>i{display:none}',
  '.inkboard .ink-gradient>:is(.ink-diamond,.ink-cylinder,.ink-document,.ink-actor)>svg{fill:none}',
  // Painted from edge to edge, not again under the lines at its sides.
  '.inkboard .ink-gradient>.ink-shape>i{background-origin:border-box}',
  '.inkboard .ink-gradient>.ink-diamond>i{display:block;clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}',
  '.inkboard .ink-shape>i{position:absolute;inset:0;border:0 solid var(--edge);background:var(--fill)}',
  // Half a line inside the box, so that all of the line is in it.
  '.inkboard :is(.ink-diamond,.ink-cylinder,.ink-document)>svg{left:var(--half);width:calc(100% - var(--hair))}',
  '.inkboard .ink-diamond>svg{top:var(--half);height:calc(100% - var(--hair))}',
  // The first leans by as much as a line is told to come in (INSET in board.ts): twice that.
  '.inkboard .ink-parallelogram{--end:16px;padding-inline:min(var(--space-5),20%)}',
  '.inkboard .ink-hexagon{--end:20px;padding-inline:min(var(--space-6),20%)}',
  // The paper is cut to the outline, and the straight lines are borders, which fall on whole pixels as every other line does.
  '.inkboard .ink-slanted>i{clip-path:polygon(var(--cut))}',
  '.inkboard .ink-parallelogram>i{--cut:var(--end) 0,100% 0,calc(100% - var(--end)) 100%,0 100%}',
  '.inkboard .ink-hexagon>i{--cut:var(--end) 0,calc(100% - var(--end)) 0,100% 50%,calc(100% - var(--end)) 100%,var(--end) 100%,0 50%}',
  ".inkboard .ink-slanted>i::before,.inkboard .ink-slanted>i::after{content:'';position:absolute;right:var(--end);left:var(--end);border-top:var(--hair) solid var(--edge)}",
  '.inkboard .ink-slanted>i::before{top:0}.inkboard .ink-slanted>i::after{bottom:0}',
  '.inkboard .ink-parallelogram>i::before{right:0}.inkboard .ink-parallelogram>i::after{left:0}',
  '.inkboard .ink-slanted>svg{top:var(--half);width:calc(var(--end) - var(--hair));height:calc(100% - var(--hair));fill:none}',
  '.inkboard .ink-slanted>svg:first-of-type{left:var(--half)}.inkboard .ink-slanted>svg:last-of-type{right:var(--half)}',
  '.inkboard .ink-cylinder{padding:calc(var(--space-6) + var(--space-1)) var(--space-3) var(--space-4)}',
  '.inkboard .ink-cylinder>i{top:calc(var(--space-3) + var(--half));bottom:calc(var(--space-3) + var(--half));border-inline-width:var(--hair)}',
  // The top face and the foot, seen from a little above.
  '.inkboard .ink-gradient>.ink-cylinder>i{top:var(--half);bottom:var(--half);clip-path:polygon(0% calc(var(--space-3)),1.7% calc(var(--space-3)*0.741),6.7% calc(var(--space-3)*0.5),14.6% calc(var(--space-3)*0.293),25% calc(var(--space-3)*0.134),37.1% calc(var(--space-3)*0.034),50% 0,62.9% calc(var(--space-3)*0.034),75% calc(var(--space-3)*0.134),85.4% calc(var(--space-3)*0.293),93.3% calc(var(--space-3)*0.5),98.3% calc(var(--space-3)*0.741),100% calc(var(--space-3)),100% calc(100% - var(--space-3)),98.3% calc(100% - var(--space-3)*0.741),93.3% calc(100% - var(--space-3)*0.5),85.4% calc(100% - var(--space-3)*0.293),75% calc(100% - var(--space-3)*0.134),62.9% calc(100% - var(--space-3)*0.034),50% 100%,37.1% calc(100% - var(--space-3)*0.034),25% calc(100% - var(--space-3)*0.134),14.6% calc(100% - var(--space-3)*0.293),6.7% calc(100% - var(--space-3)*0.5),1.7% calc(100% - var(--space-3)*0.741),0% calc(100% - var(--space-3)))}',
  '.inkboard .ink-cylinder>svg:first-of-type{top:var(--half);height:var(--space-6)}',
  '.inkboard .ink-cylinder>svg:last-of-type{bottom:var(--half);height:var(--space-3)}',
  '.inkboard .ink-document{padding-bottom:var(--space-5)}',
  '.inkboard .ink-document>i{bottom:calc(var(--space-3) + var(--half));border-width:var(--hair) var(--hair) 0}',
  '.inkboard .ink-document>svg{bottom:var(--half);height:var(--space-3)}',
  '.inkboard .ink-gradient>.ink-document>i{bottom:var(--half);clip-path:polygon(0 0,100% 0,100% calc(100% - var(--space-3)*0.5),91.7% calc(100% - var(--space-3)*0.854),83.3% calc(100% - var(--space-3)),75% calc(100% - var(--space-3)*0.854),66.7% calc(100% - var(--space-3)*0.5),58.3% calc(100% - var(--space-3)*0.146),50% 100%,41.7% calc(100% - var(--space-3)*0.146),33.3% calc(100% - var(--space-3)*0.5),25% calc(100% - var(--space-3)*0.854),16.7% calc(100% - var(--space-3)),8.3% calc(100% - var(--space-3)*0.854),0% calc(100% - var(--space-3)*0.5))}',
  // The figure stays in the middle, where lines take hold: what a long name needs below it, it has above it too.
  '.inkboard .ink-actor{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:1fr 56px 1fr;min-height:var(--h);padding:0;--h:112px}',
  '.inkboard .ink-actor>p{grid-row:3;align-self:end}',
  '.inkboard .ink-actor>svg{position:absolute;left:50%;top:calc(50% - 28px);width:40px;height:56px;translate:-50%;overflow:visible;stroke:var(--ink-2)}',
  `.inkboard ${TONED}>.ink-actor>svg{stroke:var(--hue)}`,
  '.inkboard .ink-actor>svg>path{fill:none}',
  '.inkboard .ink-gradient>.ink-actor>i{display:block;inset:auto;left:calc(50% - 9px);top:calc(50% - 27px);width:18px;height:18px;border-radius:50%}',
  // Paper of its own colour, yellow where none is said.
  '.inkboard .tone-none>.ink-note{--wash:light-dark(#f5b800,var(--yellow))}',
  `.inkboard .ink-shape.ink-note{--fill:${tint(20)};padding:var(--space-4);border-radius:var(--radius-m);background:var(--fill)}`,
  // On the part, which would cut off a shadow of what is in it.
  '.inkboard .ink-part:has(>.ink-note){border-radius:var(--radius-m);box-shadow:var(--shadow-lift)}',
];

/** What agents are told: how large each is and what it makes of its `text`. `svg`: whether a picture is taken apart where this is read. */
export const shapesAbout = (svg: boolean): string => [
  'Shapes. Each shows all of `text`, centred, every line break kept; a long one makes the shape taller. No `text`: the bare shape.',
  'box 160x72: `radius` rounds its corners: 16 for a step, 48 for a pill, where a flow starts or ends. oval 160x96. Either without `text` is a bare shape, which may lie on others.',
  'diamond 160x112: a decision; only the middle holds words, keep them short.',
  'parallelogram 176x72: input or output. hexagon 176x80: preparation.',
  'cylinder 144x104: a database. document 160x96: a box with a wavy bottom.',
  'actor 64x112: a stick figure, `text` is the name under it.',
  'note 176x176: a sticky note; yellow without a tone.',
  'path 120x80: any outline, `d` as in SVG, in points from its own corner; `view` `[w,h]` is the size `d` was drawn at, where `w` and `h` are to be other than that.',
  svg ? 'For a map, a floor plan, a logo, a poster, a scene, a machine or a character, give the whole picture as `svg`, below: it becomes these.'
    : 'For a map, a floor plan, a logo, a poster, a scene, a machine or a character, put it together from these.',
].join('\n');
