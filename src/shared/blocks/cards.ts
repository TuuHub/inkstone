// Pictures side by side, link cards, notes and the like come out in the markup
// that Ghost made common, so a site that knows it needs nothing more. For every
// other site these are the styles, in the colours of the page they are on, or
// in what it says for all blocks: see theme.ts.

import { themed } from './theme.ts';

const STYLES: Record<string, string> = {
  'kg-gallery': '.kg-gallery-card{margin:var(--ink-space,2em) 0}.kg-gallery-container{display:grid;gap:.5em}.kg-gallery-row{display:flex;gap:.5em}.kg-gallery-image{min-width:0}.kg-gallery-image img{display:block;width:100%;height:100%;margin:0;object-fit:cover;border-radius:calc(var(--ink-radius)*2/3)}',
  'kg-bookmark': `.kg-bookmark-card{margin:var(--ink-space,1.75em) 0}.kg-bookmark-container{display:flex;border-radius:var(--ink-radius);background:var(--ink-fill);color:inherit;line-height:1.5;text-decoration:none;overflow:hidden}.kg-bookmark-content{flex:1;min-width:0;padding:.8em 1em;font-size:.85em}.kg-bookmark-title{font-size:1.15em;font-weight:600}.kg-bookmark-description,.kg-bookmark-metadata{color:var(--ink-soft)}.kg-bookmark-description{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kg-bookmark-metadata{display:flex;align-items:center;gap:.4em}.kg-bookmark-icon{width:16px;height:16px;margin:0;border-radius:3px}.kg-bookmark-thumbnail{flex:0 0 9em}.kg-bookmark-thumbnail img{display:block;width:100%;height:100%;margin:0;object-fit:cover}`,
  'kg-audio': '.kg-audio-card{display:flex;gap:.9em;align-items:center;margin:var(--ink-space,1.75em) 0}.kg-audio-thumbnail{width:56px;height:56px;margin:0;object-fit:cover;border-radius:calc(var(--ink-radius)*2/3)}.kg-audio-player-container{flex:1;min-width:0}.kg-audio-title{font-weight:600}.kg-audio-card audio{display:block;width:100%;height:36px}',
  'kg-callout': `.kg-callout-card{display:flex;gap:.7em;margin:var(--ink-space,1.75em) 0;padding:.9em 1.1em;border-radius:var(--ink-radius);background:var(--ink-fill)}.kg-callout-text{flex:1;min-width:0}.kg-callout-card-blue{background:#3b82c81f}.kg-callout-card-green{background:#4c9a661f}.kg-callout-card-yellow{background:#c9992a24}.kg-callout-card-red{background:#c8503c1f}.kg-callout-card-pink{background:#c65d8c1f}.kg-callout-card-purple{background:#8060c01f}`,
  'kg-toggle': '.kg-toggle-card{margin:var(--ink-space,1.5em) 0}.kg-toggle-card summary{font-weight:600;cursor:pointer}.kg-toggle-content{padding-inline-start:1.1em}',
  'kg-button': `.kg-button-card{margin:var(--ink-space,1.75em) 0}.kg-button-card.kg-align-center{text-align:center}.kg-btn{display:inline-block;padding:.45em 1.1em;border-radius:calc(var(--ink-radius)*5/6);background:var(--ink-fill,color-mix(in srgb,currentColor 12%,transparent));color:inherit;text-decoration:none}`,
  'kg-video': '.kg-video-card{margin:var(--ink-space,2em) 0}.kg-video-card video{display:block;max-width:100%;height:auto;max-height:80vh;margin-inline:auto;border-radius:calc(var(--ink-radius)*2/3)}',
  'kg-embed': '.kg-embed-card{margin:var(--ink-space,2em) 0}.kg-embed-card iframe{display:block;width:100%;border:0;border-radius:calc(var(--ink-radius)*2/3)}',
  'kg-widget': '.kg-widget-card{margin:var(--ink-space,2em) 0;container-type:inline-size}.kg-widget-card iframe{display:block;width:100%;border:0;border-radius:calc(var(--ink-radius)*2/3)}',
  'contains-task-list': '.contains-task-list{list-style:none;padding:0}.contains-task-list .contains-task-list{padding-inline-start:1.7em}.task-list-item{display:flex;gap:.6em}.task-list-item>div{flex:1;min-width:0}.task-list-item p{margin:.25em 0}.task-list-item>input{flex:none;width:1em;height:1em;margin:.72em 0 0}',
};

/** What a site that draws these itself calls them, all together. */
export const CARDS = 'cards';

/** The styles of those that are in there. */
export const cardStyles = (html: string): string => Object.entries(STYLES).filter(([name]) => new RegExp(`class="[^"]*\\b${name}`, 'u').test(html)).map(([, css]) => themed(css)).join('');
