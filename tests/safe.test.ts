// A block can come from a stranger, and "cannot reach outside its own box, or
// style anything but itself" (the manual, blocks). Here its HTML and styles are
// made of pieces put together by chance, and read by real parsers. What
// tests/blocks.test.ts says by example is not said again.

import { describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import { parse, parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';

import { NEW_BLOCK } from '#core/shared/blocks/define.ts';
import { draw } from '#core/shared/blocks/draw.ts';
import { safeCss, safeHtml } from '#core/shared/blocks/safe.ts';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

let seed = 7;
const chance = (below: number) => (seed = (seed * 48_271) % 2_147_483_647) % below;
const made = (pieces: string[], most: number) => Array.from({ length: 1 + chance(most) }, () => pieces[chance(pieces.length)]!).join('');

const all = (node: Node): Node[] => [node, ...('childNodes' in node ? node.childNodes.flatMap(all) : [])];
const elements = (node: Node) => all(node).filter((one): one is Element => 'tagName' in one);

const HTML = ['<div>', '</div>', '<p>', '</p>', '<ul>', '</ul>', '<a href="https://a.test">', '</a>', '<table>', '</table>', '<tr>', '<td>', '</td>', '<svg>', '</svg>', '<svg/>', '<math>', '<script>', '</script>', '<style>', '</style>', '<!--', '-->', '<img src=x onerror=y>', '<img src="/a.png">', ' onclick=1', 'x', '"', "'", '<', '>', '/>', '</br>', '<h2>', '</h3>', '<button>', '<form>', '<iframe>', '</iframe>', '<plaintext>', '<textarea>', '<title>', '<b>', '</i>', '<noscript>', '<template>', '</template>', '<select>', '<![CDATA[', ']]>', '</ x>', '<foreignobject>', '<desc>', '<video>', '<caption>', '<details>', '<summary>', '<dd>',
  '<div onclick=1>', '<img src="/a.png" onerror=y>', '<p id=box2 onload=y>', '<a href="javascript:x">', '<a href="&#106;avascript:x">', '<a href="java&Tab;script:x">', '<a href=" jAvAsCrIpT:x">', '<img src="data:text/html,x">', '<p style="a:expression(1)">', '<p style="behavior:url(x)">', '<a target=_top rel=opener href=/a>', '<meta http-equiv=refresh>', '<base href=//e.test>', '<object>', '<embed>', '<link rel=stylesheet href=//e.test>', '\uE000', '\uE001content'];
const MAY = new Set('a abbr address article aside audio b bdi bdo blockquote br caption cite code col colgroup data dd del details dfn div dl dt em figcaption figure footer h2 h3 h4 h5 h6 header hr i img ins kbd li mark meter ol p picture pre progress q rp rt ruby s samp section small source span strong sub summary sup table tbody td tfoot th thead time tr u ul var video wbr circle defs ellipse g line linearGradient path polygon polyline radialGradient rect stop svg text tspan'.split(' '));

describe('the HTML of a block', () => {
  test('stays in its box, with only what is known, and nothing that runs', () => {
    for (let round = 0; round < 6000; round += 1) {
      const source = made(HTML, 10);
      const page = parseFragment(`<div id="box">${safeHtml(source, 'x-')}</div><p id="after">z</p>`);
      const outside = page.childNodes.map((node) => ('attrs' in node ? node.attrs[0]!.value : node.nodeName));
      expect([source, outside]).toEqual([source, ['box', 'after']]);
      const inside = elements(page).filter((element) => element.attrs[0]?.value !== 'after');
      expect([source, inside.map(({ tagName }) => tagName).filter((tag) => !MAY.has(tag))]).toEqual([source, []]);
      expect([source, inside.flatMap(({ attrs }) => attrs).filter(({ name, value }) => /^on|^http-equiv$/u.test(name) || /^\s*(?:javascript|vbscript|data:text)/iu.test(value) || value === '_top' || value === 'opener')]).toEqual([source, []]);
    }
  });

  // An item, a row or a cell without its list or table is no longer one. A block can stand in a list item or a table cell of a
  // text, and `<li>` there would end the page's own item.
  test('a list item of its own does not end the one the block stands in', () => {
    const page = parseFragment(`<ul><li><div id="box">${safeHtml('<li>x</li>', 'x-')}</div></li></ul>`);
    expect(elements(page).filter(({ tagName }) => tagName === 'ul')[0]!.childNodes.length).toBe(1);
  });

  // A browser ends an open item, heading, cell or drawing by itself when the next one begins. Ends that are written for
  // those as well close the box, and what comes after them lies in the page.
  test('ends nothing of the page around it, wherever it stands', () => {
    const TAGS = 'div p ul ol li dl dd dt table tr td th caption tbody thead col a b svg text h2 h3 section span ruby rt details summary'.split(' ');
    const PAGES = ['<div>@<p>z</p></div>', '<ul><li>@<p>z</p></li></ul>', '<dl><dd>@<p>z</p></dd></dl>', '<table><tbody><tr><td>@</td><td>z</td></tr></tbody></table>'];
    /** The page without what is in the box. */
    const around = (page: string, block: string) => {
      const whole = parse(page.replace('@', `<div id="box"><div>${block}</div></div>`));
      for (const one of elements(whole)) if (one.attrs.some(({ value }) => value === 'box')) one.childNodes = [];
      return serialize(whole);
    };
    const clean = PAGES.map((page) => around(page, ''));
    const known = ['<ul><li><div><li></li></div></li></ul>', '<dl><dd><div><dd></dd></div></dd></dl>', '<h2><div><h3><h4></h4></h3></div></h2>', '<section><div><svg><section><p></p></section></svg></div></section>', '<table><table>z'].map((one) => one.repeat(3));
    const any = Array.from({ length: 5000 }, () => made(TAGS.flatMap((tag) => [`<${tag}>`, `<${tag}>`, `</${tag}>`]), 9));
    for (const source of [...known, ...any]) {
      const html = safeHtml(source, 'x-');
      expect([source, PAGES.map((page) => around(page, html))]).toEqual([source, clean]);
    }
  });
});

/** As a browser reads the value of a `style` that came through. */
const styled = (style: string) => {
  const html = safeHtml(`<div style="${style.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}">x</div>`, 'x-');
  return new JSDOM(html).window.document.querySelector('div')!.style;
};

// What a browser reads as a declaration of its own is looked at as one. What is left of a stranger's block
// that can lie over a page (`inset`, `transform`, less than no margin) is held in by the box around it:
// jsdom lays nothing out, so `tests/browser/blocks.browser.ts` looks at that.
describe('a block cannot lie over the page', () => {
  test('not by saying so', () => {
    expect([styled('position:fixed;top:0').position, styled('POSITION : Sticky !important').position, styled('po\\73 ition:fixed').position]).toEqual(['', '', '']);
  });

  test('not behind a bracket that nothing opened', () => {
    expect(styled('color:);position:fixed;width:(').position).toBe('');
  });

  // A string ends with its line in CSS.
  test('not behind a string that its line does not close', () => {
    expect(styled('color:"\n;position:fixed;a:"').position).toBe('');
  });

  // In a `style` there is no sheet to take comments out of first.
  test('not behind a quote in a comment', () => {
    expect(styled("x:/*'*/;position:fixed;y:'").position).toBe('');
  });

  test('not by a name that stands for it', () => {
    expect(styled('--p:fixed;position:var(--p)').position).toBe('');
  });
});

// Sheets are put together: a post for a site of files has those of all its blocks in one.
const HEADS = ['.a', '&', 'body', 'html', ' ', ':root', ',', ':has(', ':is(', ':not(&)', '+', '~', '>', '*', '"', "'", '(', ')', '/*', '*/', '\n', '<', '[', '</style>'];
const BODIES = ['color:red', ';', '.b', '&', '{', '}', '"', "'", '(', ')', '/*', '*/', '\n', 'background:', 'url(https://a.test/c)', 'url(//e.test/x)', 'url(/in)', '@import "x";', '</style>', '<', ' '];
const rule = (): string => {
  if (chance(8) === 0) return `${['@media (min-width:1px)', '@supports (color:red)', '@keyframes k', '@font-face', '@import "x"'][chance(5)]}{${chance(2) ? `0%{${made(BODIES, 4)}}` : rule()}}`;
  // Half of each as it should be, so that much of it comes through.
  const head = chance(2) ? made(['.a', '.b:hover', '& > p', ', body', ' html', ':not(&)', ' .c'], 3) : made(HEADS, 3);
  const body = chance(2) ? made(['color:red;', 'background:url(https://a.test/c);', 'margin:0;', '.d{color:red}', '& b{margin:0}', 'body &{color:red}'], 3) : made(BODIES, 5);
  return `${head}{${body}${chance(6) ? '' : '}'}`;
};
const sheet = () => Array.from({ length: 1 + chance(3) }, rule).join('');

/** A selector list at its commas, but not those in brackets or quotes. */
const listed = (selectors: string) => {
  const parts = [''];
  let [depth, quote] = [0, ''];
  for (const letter of selectors) {
    if (quote) { if (letter === quote) quote = ''; } else if (letter === '"' || letter === "'") quote = letter;
    else if (letter === '(' || letter === '[') depth += 1;
    else if (letter === ')' || letter === ']') depth -= 1;
    else if (letter === ',' && depth === 0) { parts.push(''); continue; }
    parts[parts.length - 1] += letter;
  }
  return parts;
};

describe('the styles of a block', () => {
  test('name nothing but the block, load only over https, and end no sheet', () => {
    const { window } = new JSDOM('');
    let rules = 0;
    const walk = (source: string, list: CSSRuleList) => {
      for (const rule of list as unknown as { selectorText?: string; style?: CSSStyleDeclaration; cssRules?: CSSRuleList; name?: string }[]) {
        if (rule.selectorText !== undefined) {
          rules += 1;
          // Each of a list by itself: one that names the block does not speak for the next.
          expect([source, listed(rule.selectorText).filter((one) => !one.includes('.r'))]).toEqual([source, []]);
          expect([source, /url\((?!\s*["']?https:\/\/)/u.test(rule.style?.cssText ?? '')]).toEqual([source, false]);
        }
        if (rule.cssRules && !rule.name) walk(source, rule.cssRules);
      }
    };
    // What the parser makes nothing of, it says, and there is nothing to look at.
    window.console.error = () => undefined;
    for (let round = 0; round < 4000; round += 1) {
      const source = sheet();
      const css = safeCss(source, '.r', 'x-');
      expect([source, /<\/style/iu.test(css)]).toEqual([source, false]);
      const style = window.document.createElement('style');
      style.textContent = css;
      window.document.head.append(style);
      if (style.sheet) walk(source, style.sheet.cssRules);
      style.remove();
    }
    expect(rules).toBeGreaterThan(200);
  });

  // `(` takes the `}` and all that comes after it, and with that the styles of every block that follows.
  test('leave nothing open for the sheet of the next block', () => {
    for (const source of ['.a{color:rgb(}', '.a{width:[}', ".a{content:'x"]) {
      const { window } = new JSDOM(`<style>${safeCss(source, '.r', 'x-')}.next{color:red}</style>`);
      const found = [...window.document.styleSheets[0]!.cssRules].map((rule) => (rule as CSSStyleRule).selectorText);
      expect([source, found.includes('.next')]).toEqual([source, true]);
    }
  });

  // Whatever is taken out must not make something new of what stood on both sides of it.
  test('are what was looked at, also once they are in the page', () => {
    const tries = [
      '@media (width <\n/style><\nimg src=x onerror=y>){.a{color:lime}}', 'body:is(:not(b), &){color:lime}', 'body:has(:not(b) &){color:lime}', 'p:not([a=")&"]){color:lime}',
      '.x/<*,[a="*/,body/<*"]*/{color:lime}', '.a{x:/\n*;content:"*/} body{color:lime;"}', '&/{ &<&*{color:lime}', 'b*/ {>\f&*/.a{color:lime}',
    ];
    for (const css of tries) {
      const drawn = draw({ name: 'far', given: {} }, { ...NEW_BLOCK, name: 'far', template: '<p class="a">x</p>', css });
      const { document } = new JSDOM(`<body><style>${drawn.css}.next{color:blue}</style><p class="next">z</p>${drawn.html}</body>`).window;
      expect([css, document.querySelectorAll('img').length, document.body.firstElementChild!.nextElementSibling!.className]).toEqual([css, 0, 'next']);
      const style = document.defaultView!.getComputedStyle.bind(document.defaultView);
      expect([css, style(document.body).color, style(document.querySelector('.next')!).color]).toEqual([css, expect.not.stringMatching(/lime|0, 255, 0/u), expect.stringMatching(/blue|0, 0, 255/u)]);
    }
  });
});
