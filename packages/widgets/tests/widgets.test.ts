import { expect, test } from 'bun:test';

import { changesIn, codeIn, GUIDE, kindOf, makeWidget, mergeChanges, withChanges, withoutChanges, type Change, type Changes, policyFor, renew, roomFor, runs, titleOf, WidgetError, widgetMaker, WIDTHS } from '../src/index.ts';
import { boardFrom } from '../../board/src/board.ts';
import { guideWith } from '../src/guide.ts';

const COUNTER = `import { useState } from 'react';
import { Heart, Moon as Night } from 'lucide-react';

export default function Counter() {
  const [count, setCount] = useState(0);
  return <button className="rounded-md bg-teal-600 dark:bg-teal-300" onClick={() => setCount(count + 1)}><Heart size={12} />{count}</button>;
}`;

// What `bun parts/build.ts` makes, as small as it goes: nothing runs here.
const FILES: Record<string, string> = {
  'index.json': JSON.stringify({ react: { gives: ['react', 'react/jsx-runtime', 'react-dom/client'], needs: [] }, ui: { gives: ['@/lib/utils', '@/components/ui'], needs: ['react'] }, recharts: { gives: ['recharts'], needs: ['react'] } }),
  'icons.json': JSON.stringify({ names: { Heart: 'heart', Moon: 'moon' }, nodes: { heart: [['path', { d: 'M1 1' }]], moon: [['path', { d: 'M2 2' }]] } }),
  'react.js': '/* react */', 'ui.js': '/* ui */', 'recharts.js': '/* recharts */', 'lay.js': '/* lay */',
};
const wrong = (work: Promise<unknown>): Promise<WidgetError> => work.then(() => { throw new Error('It was made'); }, (error: unknown) => error as WidgetError);

test('what runs is told from what is read', () => {
  expect(kindOf(COUNTER)).toBe('jsx');
  expect(kindOf('<!doctype html><html><body>x</body></html>')).toBe('page');
  expect(kindOf('<svg viewBox="0 0 1 1"></svg>')).toBe('piece');
  expect(kindOf('Some words about <b>HTML</b>.')).toBeNull();
  expect(kindOf('const a = 1;\nexport const b = 2;')).toBeNull();

  expect(runs(COUNTER)).toBe(COUNTER);
  expect(runs(`\`\`\`jsx\n${COUNTER}\n\`\`\``)).toBe(COUNTER);
  expect(runs('<style>p{}</style><p>a</p><script>1</script>')).not.toBeNull();
  // A page that holds nothing but text is a text, and code in the middle of words stands there to be read.
  expect(runs('<html><body><h1>Title</h1><p>Words</p></body></html>')).toBeNull();
  expect(runs('<p>Words</p>')).toBeNull();
  expect(runs(`Like this:\n\n${COUNTER}`)).toBeNull();
  expect(runs(`\`\`\`jsx\n${COUNTER}\n\`\`\`\n\nand\n\n\`\`\`jsx\n${COUNTER}\n\`\`\``)).toBeNull();
  expect(runs('export const add = (a, b) => a + b;')).toBeNull();

  // An answer holds more than the code.
  expect(codeIn(`Here it is.\n\n\`\`\`bash\nbun add x\n\`\`\`\n\n\`\`\`tsx\n${COUNTER}\n\`\`\`\n\nIt counts.`)).toBe(COUNTER);
  expect(titleOf('<title>A  <i>pond</i></title><h1>No</h1>')).toBe('A pond');
  expect(titleOf('<h1>{name}</h1><h2>Pond</h2>')).toBe('Pond');
});

test('nothing pasted keeps the reading of it busy', () => {
  const long = 100_000;
  for (const text of ['<!---->'.repeat(long / 7), `${' \n'.repeat(long)}x`, `let A=a${'0'.repeat(long)}`, `export default 1\nreturn${' '.repeat(long)}`]) expect(runs(text)).toBeNull();
  expect(codeIn(`\`\`\`${'\t'.repeat(long)}`)).toStartWith('```');
  // What stands before a page does not hide it, and a comment ends where a browser ends it.
  expect(kindOf('<!-- one --> <!-- two -->\n<!doctype html><p>x</p>')).toBe('page');
  expect(changesIn('<p>x</p>\n<!--inkstone:changes {"width":1,"list":[{"op":"add","key":"a","kind":"text","text":"t","x":0,"y":0,"w":1,"h":1}]}--!>')?.width).toBe(1);
});

test('a component becomes one page, with what it asks for and no more', async () => {
  const asked: string[] = [];
  const make = widgetMaker({ read: async (file) => { asked.push(file); return new TextEncoder().encode(FILES[file]); } });
  const { page, code, kind, title, notes } = await make(`Here it is:\n\n\`\`\`jsx\n${COUNTER}\n\`\`\``, 'A counter');
  expect({ code, kind, title, notes }).toEqual({ code: COUNTER, kind: 'jsx', title: 'A counter', notes: [] });
  expect(page).toContain(`<script src="data:text/javascript;base64,${btoa('/* react */')}"></script>`);
  expect(page).toContain('.bg-teal-600');
  expect(page).toContain('"Heart":[["path",{"d":"M1 1"}]]');
  // Each library is read once.
  await make(COUNTER);
  expect(asked.toSorted()).toEqual(['icons.json', 'index.json', 'react.js']);
  // Kept elsewhere it is asked for from there.
  const kept = widgetMaker({ read: async (file) => new TextEncoder().encode(FILES[file]), keep: async (script) => `/libraries/${script.length}.js` });
  expect((await kept('import { Card } from "./components/ui/card";\nimport { Pie } from "https://esm.sh/recharts@2.12.0?bundle";\nexport default () => <Card><Pie /></Card>;')).page)
    .toContain('<script src="/libraries/11.js"></script><script src="/libraries/8.js"></script><script src="/libraries/14.js"></script>');
});

test('what is wrong with it is said, with its line', async () => {
  const make = widgetMaker({ read: async (file) => new TextEncoder().encode(FILES[file]) });
  expect(await wrong(make('import { useState } from "react";\nexport default () => {\n  return <p>{</p>;\n}'))).toMatchObject({ name: 'WidgetError', line: 3 });
  const missing = await wrong(make('import React from "react";\nimport { Map } from "mapbox-gl";\nexport default () => <Map />;'));
  expect(missing.message).toStartWith('No library mapbox-gl. Available: react, ');
  expect(missing).toMatchObject({ line: 2, note: { with: { name: 'mapbox-gl' } } });
  expect((await wrong(makeWidget('Hello'))).message).toBe('Not a component or HTML');
  expect((await make(COUNTER.replace('Heart,', 'Heart, Teapot,'))).notes).toEqual([{ say: 'No icon called {names}', with: { names: 'Teapot' } }]);
});

test('a page made long ago speaks the way of today', async () => {
  const { page } = await makeWidget('<svg viewBox="0 0 1 1"><path stroke="currentColor"/></svg>');
  const [script] = page.match(/<script data-inkstone="1:0">[^\n]*<\/script>/u)!;
  expect(renew(page)).toBe(page);
  expect(renew(page.replace(script, '<script data-inkstone="1:0">old()</script>'))).toBe(page);
  expect(renew(page.replace(script, '<!--inkstone:1:0-->'))).toBe(page);
});

test('it is let ask for scripts where they are, and for nothing else', () => {
  expect(policyFor()).toStartWith("sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' data: https://cdnjs.cloudflare.com");
  expect(policyFor('https://a.example/libraries/')).toContain("'unsafe-eval' https://a.example/libraries/ https://");
  expect(policyFor()).not.toContain('connect-src');
});

test('HTML has its libraries and letters brought in once', async () => {
  const asked: string[] = [];
  const out = async (address: string) => {
    asked.push(address);
    const response = address.includes('fonts.googleapis') ? new Response(`@font-face { font-family: 'Lora'; font-weight: 400; src: url(https://fonts.gstatic.com/l/a.woff2); }\n@font-face { font-family: 'Lora'; font-weight: 700; src: url(https://fonts.gstatic.com/l/a.woff2); }`)
      : address.includes('gone') ? new Response(null, { status: 404 }) : new Response(address.includes('gstatic') ? 'woff' : 'let chart;');
    return response;
  };
  const html = `<!doctype html>
<link rel="preconnect" href="https://fonts.gstatic.com">
<link href="https://fonts.googleapis.com/css2?family=Lora:wght@400;700&amp;display=swap" rel="stylesheet">
<script src="https://cdn.jsdelivr.net/npm/chart.js" integrity="sha384-x" crossorigin="anonymous"></script>
<script src="https://cdnjs.cloudflare.com/gone.js"></script>
<script src="https://tracker.example/a.js"></script>
<p>水</p>`;
  const { page: made, notes } = await widgetMaker({ keep: async (bytes) => `/widget/${bytes.length}.js`, fetch: out })(html);
  expect(made).toContain('<script src="/widget/10.js"></script>');
  expect(made).toContain('font-weight:400 700;');
  expect(made).toContain(`data:font/woff2;base64,${btoa('woff')}`);
  // A line stays the line it was.
  expect(made.split('\n').findIndex((line) => line === '<p>水</p>')).toBe(6);
  // One that cannot be had now is left for the reader's browser; one from anywhere else is not let in, and that is said.
  expect(made).toContain('https://cdnjs.cloudflare.com/gone.js');
  expect(notes).toEqual([{ say: '{what} is unavailable, left out', with: { what: 'tracker.example' } }]);
  expect(asked.some((address) => address.includes('tracker'))).toBe(false);
  expect(new URL(asked.find((address) => address.includes('googleapis'))!).searchParams.get('text')).toContain('水');
});

test('its room is known before it loads, at any width', () => {
  const sizes = WIDTHS.map((width) => (width < 640 ? 300 : 200));
  const at = (style: string, width: number) => {
    const sum = style.replace(/^height:(?:calc)?/u, '').replaceAll('100cqw', String(width)).replaceAll('px', '').replaceAll('clamp(', 'clamp(').replaceAll('max(', 'Math.max(');
    return Math.round(new Function('clamp', `return ${sum}`)((low: number, value: number, high: number) => Math.min(high, Math.max(low, value))) as number);
  };
  expect([200, 639, 640, 1200].map((width) => at(roomFor(sizes), width))).toEqual([300, 300, 200, 200]);
  // Taller as it narrows, and in between by its share.
  const words = WIDTHS.map((width) => 1000 - width);
  expect([260, 450, 900].map((width) => at(roomFor(words), width))).toEqual([740, 550, 100]);
  expect(roomFor(WIDTHS.map(() => 88))).toBe('height:88px');
  expect(roomFor([])).toContain('aspect-ratio:16/9');
  expect(roomFor(words, 420)).toBe('height:420px');
});

const AT = { tag: 'text', cls: '', geo: '80|55', text: 'Draft */ -->', data: '', path: 'svg:0/g:0/text:0' };
const moved: Changes = { width: 640, list: [{ op: 'box', at: AT, dx: 12, dy: -3 }, { op: 'text', at: AT, index: 0, from: 'Draft */ -->', to: '</script><!-- done' }] };

test('what a person changed stands at the end of the code, and ends no comment or script', async () => {
  for (const [code, open, close] of [['<svg viewBox="0 0 1 1"></svg>', '<!--inkstone:changes ', '-->'], [COUNTER, '/*inkstone:changes ', '*/']] as const) {
    const both = withChanges(code, moved);
    expect(changesIn(both)).toEqual(moved);
    expect(withoutChanges(both)).toBe(code);
    expect(both.slice(code.length + 1, code.length + 1 + open.length)).toBe(open);
    expect(both.slice(code.length + 1 + open.length, -close.length)).not.toMatch(/[<>/*]/u);
    expect(kindOf(both)).toBe(kindOf(code));
    // Changed again it stands there once, and with nothing changed not at all.
    expect(withChanges(both, moved)).toBe(both);
    expect(withChanges(both, { width: 640, list: [] })).toBe(code);
  }
});

test('only what has the shape of a change is taken for one', () => {
  const said = (list: unknown[], width: unknown = 640) => `<p></p>\n<!--inkstone:changes ${JSON.stringify({ width, list })}-->`;
  const good: Change = { op: 'delete', at: AT };
  expect(changesIn(said([good, { op: 'run' }, { op: 'box', at: AT, dx: '1', dy: 0 }, { op: 'delete', at: { ...AT, tag: 'a b' } }, { op: 'color', at: AT, prop: 'position', value: 'fixed' }, null]))?.list).toEqual([good]);
  expect(changesIn(said([good], '640'))).toBeNull();
  expect(changesIn('<p></p>\n<!--inkstone:changes {broken-->')).toBeNull();
});

test('where two changed the same thing, the person\'s own holds', () => {
  const theirs: Changes = { width: 500, list: [{ op: 'box', at: AT, dx: 1, dy: 1 }, { op: 'delete', at: { ...AT, path: 'svg:0/g:1' } }] };
  expect(mergeChanges(null, theirs, moved)).toEqual({ width: 640, list: [theirs.list[1]!, ...moved.list] });
  expect(mergeChanges(null, null, moved)).toEqual(moved);
});

test('what a person only had from when they began is not laid over what others did since', () => {
  const at = (dx: number): Change => ({ op: 'box', at: AT, dx, dy: 0 });
  const red: Change = { op: 'color', at: AT, prop: 'fill', value: '#f00' };
  const began: Changes = { width: 640, list: [at(10)] };
  // Somebody moved it on and saved; this one only coloured it.
  expect(mergeChanges(began, { width: 640, list: [at(20)] }, { width: 640, list: [at(10), red] })?.list).toEqual([at(20), red]);
  // Or they took the move away, or this one did.
  expect(mergeChanges(began, null, { width: 640, list: [at(10), red] })?.list).toEqual([red]);
  expect(mergeChanges(began, { width: 640, list: [at(10), red] }, null)?.list).toEqual([red]);
  expect(mergeChanges(began, { width: 640, list: [at(20)] }, began)?.list).toEqual([at(20)]);
});

test('changes that are too many to be read are not thrown away with the code they stand in', async () => {
  const many: Changes = { width: 640, list: Array.from({ length: 2001 }, (_, n) => ({ op: 'delete' as const, at: { ...AT, path: `svg:0/g:${n}` } })) };
  const code = withChanges('<div><p>Draft</p></div>', many);
  expect((await widgetMaker({ read: async (file) => new TextEncoder().encode(FILES[file]) })(code)).code).toBe(code);
});

test('a page with changes brings what lays them over it, and one without brings nothing', async () => {
  const make = widgetMaker({ read: async (file) => new TextEncoder().encode(FILES[file]), keep: async () => '/widget/lay.js' });
  const code = '<div><p>Draft</p></div>';
  expect((await make(code)).page).not.toContain('__changes');
  const made = await make(withChanges(code, moved));
  expect(made.page).toContain('window.__changes=');
  expect(made.page).toContain('<script src="/widget/lay.js"></script>');
  // The code keeps them, and what is said in them ends no script.
  expect(changesIn(made.code)).toEqual(moved);
  expect(made.page.split('window.__changes=')[1]!.split('</script>')[0]).not.toContain('<');
});

test('a comment is only taken for changes where it is the last line by itself', () => {
  expect(changesIn('<p></p><!--inkstone:changes {"width":1,"list":[]}-->')).toBeNull();
  // A long line of its beginnings is read at once.
  const long = '/*inkstone:changes {'.repeat(50_000);
  const from = performance.now();
  expect(withoutChanges(long)).toBe(long);
  expect(performance.now() - from).toBeLessThan(200);
});

test('a board does not go on a board, however its code is written', async () => {
  const make = widgetMaker({ read: async (file) => new TextEncoder().encode(FILES[file]) });
  const inner = JSON.stringify({ board: 1, items: [] });
  for (const code of [inner, `\`\`\`json\n${inner}\n\`\`\``, `Here:\n\n\`\`\`\r\n${inner}\r\n\`\`\``]) {
    expect((await wrong(make(JSON.stringify({ board: 1, items: [{ id: 'in', kind: 'html', x: 0, y: 0, code }] })))).message).toBe('Item "in": a board does not go on a board');
  }
});

test('the guide shows a board that can be taken as it stands, and offers only what is taken', async () => {
  const [, example] = /\n`(\{"board".*\})`\n/u.exec(GUIDE)!;
  expect(boardFrom(example!).items).toHaveLength(3);
  expect(GUIDE).toContain('lines split by `\\n`');
  // Nothing here takes an SVG apart, which the server does.
  expect(GUIDE).not.toContain('"svg"');
  expect(GUIDE).not.toContain('`svg`');
  expect(guideWith({ example: '', items: '', added: '' })).toContain('"svg": ');
});
