// A board is an SVG with an Excalidraw scene inside, which an agent and a person
// change in turns. `REAL` is what Excalidraw 0.18.1 exported in Chromium.

import { expect, test } from 'bun:test';

import { JSDOM } from 'jsdom';

import { BadChange, changeScene, describeScene, indexAfter } from '#core/shared/board/change.ts';
import { drawScene, pictureOf } from '#core/shared/board/draw.ts';
import { wrap } from '#core/shared/board/layout.ts';
import { mergeElements, mergeScenes } from '#core/shared/board/merge.ts';
import { BadScene, type Element, LIMITS, readScene, type Scene, writeScene } from '#core/shared/board/scene.ts';

const REAL = `<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 100" width="500" height="100"><!-- svg-source:excalidraw --><metadata><!-- payload-type:application/vnd.excalidraw+json --><!-- payload-version:2 --><!-- payload-start -->eyJ2ZXJzaW9uIjoiMSIsImVuY29kaW5nIjoiYnN0cmluZyIsImNvbXByZXNzZWQiOnRydWUsImVuY29kZWQiOiJ4nO2XS27bMFx1MDAxMED3OYWhbFNHpCyJyi6/olm0KJpcdTAwMDJdXHUwMDE0WVDSxCZCk1x1MDAwMkXHToNcdTAwMWOgi96jt+hx2mOUlG1Rkp2Pg6Roi8RAIM6MhsPhvCF1vdXrefqqXHUwMDAwb6/nwSyjnOWKTr1cdTAwMWQrv1x1MDAwNFUyKYxcblfjUk5UVlmOtC72dndnfVxypZ5cdTAwMWJcdTAwMDOHMVxiXVx1MDAxYfVnM+71rqv/RsNy+1xurcwqwXI+XHUwMDA1maZiyMGpZkbu16Or1mjKcj0yXHUwMDEyXHUwMDE0OdlcYthwpI2QONncZfPNUit5XHUwMDAxh5JLZefdRmB/btaUZlx1MDAxN0MlJ1wir220oqIsqDJLcnbnjPNTfVV5N9kwufI6c3xaxIg78tveMpNcdTAwMGVHXHUwMDAyyrJcdTAwMTWvLGjGtF098p3URlic5FWGz1xcTIqO4cSmWEw4r8VM5DCr8u63Zlx1MDAxM/litpZ1XHRgPURxXHUwMDEwRDhIolrhSiDoyt5JUVx1MDAxNVx1MDAwM/JcdTAwMDckwInf2Fx1MDAxNVZcdTAwMWWZctCVz3PKS3CZtlx1MDAxMVx1MDAxY3dLpVkurVxu0TBz6W9cdTAwMTbTK05T4F6tudlZ72hhnradLN1TpeS04WTx5JI7KXI6X1x1MDAwNopcdTAwMTOCXHRcblx0xiGp9ZyJi24uucwu3Mq3XHUwMDFh0XWISFeJXHUwMDAwzllRdnhcYvBcdTAwMGJcdTAwMTFPSlx1MDAwNHo4XHUwMDExKEZcYttcdTAwMDLfXGJcdPOGnyRJXHUwMDE04j+HRPo/IEHXMDGPqEVcdTAwMDSKwn7YYmKwXHUwMDA2ikGyXG7FXHUwMDBiXHUwMDEztzCBXHUwMDFmzkRcdTAwMWPGkY9cYlx1MDAxOaxBYkW2RFwiJHFgfoQ8hoinrL5aXFxI1lx1MDAwNc499VxcnqtB/Xy2s9a6UWxcdTAwMWT7XHUwMDE1gDgt9aFcdTAwMWOPmTZcdTAwMGJ5b4NYybOmSlx1MDAxZpi9YWJodI7e5SXrpHOjslx1MDAxYiyzSas8bCnQwmZ+Iaj7gVx1MDAwN1wiv997+ljvVfT7XHUwMDE22lx1MDAxMdCVijNzN3VduoGncvqwVrHodyv9otUg51x1MDAwN6jpXHUwMDE2ITJlS1x1MDAxMG63XHJMXHUwMDFhfWTZOFxi6ZMkXHUwMDFhkEFcdTAwMTA7Zd1BsOv6/2pcdTAwMGJBz9NCglxyjtUo9CNz21xmNzpWXHUwMDEzXHUwMDEyXHUwMDEx0rqePmFcdTAwMGZxh8VcdTAwMDY9pKo1s/YjRc9179e3rz+//2jsolx1MDAxNPqUfZnfXGJa0td0zPhVa/usq33OhjZcdTAwMDNeZqJcdTAwMDblNVx1MDAxM6GZ+TirXHLGLM+b302ZcUqZXHUwMDAw1W1ccp5UbMhcdTAwMDTlXHUwMDFm71xmlU60/Fx1MDAwMOU8WK0m0MxcdTAwMDa8WVx1MDAxNj/qo/CuXHUwMDFi7Vx1MDAwNkxGcVx1MDAxZlxygiBGYWRcdTAwMGZcdTAwMTSXiFx1MDAwNZdGXHUwMDExY1x1MDAxMoc4XGaIn7hcdTAwMGW/pNReXHUwMDAx4sjcz8hcdTAwMGKlm1A6eDilQeRcdTAwMWJMg1x1MDAwMDfr8N7Pwdi3XHUwMDA3ffCoq++zQvpcdTAwMDEuXHUwMDE5TP9cdTAwMDY809vx7Fx1MDAwNrkxmFuLu4ZHi+JUm1x1MDAxY9ZnvKlcdTAwMTiWd1x1MDAxNjyXaaiO8oborczhWNCUd/Pp2fBcdTAwMGVWXHUwMDAx2T6v/uyXQ9VcdTAwMWIsXHUwMDFjYPf0+mbr5jfF1Yp3In0=<!-- payload-end --></metadata></svg>`;

const real = async () => (await readScene(REAL))!;
const by = (scene: Scene | Element[], id: string) => (Array.isArray(scene) ? scene : scene.elements).find((e) => e.id === id)!;
const texts = (scene: Scene) => Object.fromEntries(describeScene(scene).filter((e) => e.text).map((e) => [e.id, e.text]));
const parsed = (svg: string) => {
  const document = new new JSDOM('').window.DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(document.querySelector('parsererror')).toBeNull();
  return document;
};
/** A payload as Excalidraw packs one, around whatever JSON is given. */
async function packed(json: string, compressed = true): Promise<string> {
  const bytes = compressed ? new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()) : new TextEncoder().encode(json);
  const payload = Buffer.from(JSON.stringify({ version: '1', encoding: 'bstring', compressed, encoded: Buffer.from(bytes).toString('latin1') }), 'latin1').toString('base64');
  return `<svg xmlns="http://www.w3.org/2000/svg"><metadata><!-- payload-type:application/vnd.excalidraw+json --><!-- payload-version:2 --><!-- payload-start -->${payload}<!-- payload-end --></metadata></svg>`;
}
const sceneOf = (elements: unknown[], files = {}) => JSON.stringify({ type: 'excalidraw', version: 2, elements, appState: {}, files });
const box = { id: 'x', type: 'rectangle', x: 0, y: 0, width: 10, height: 10 };

test('the scene of a real export is read', async () => {
  const scene = await real();
  expect(scene.elements.map((e) => e.id)).toEqual(['a', 'b', 'ab', 'a-label', 'b-label']);
  expect(scene.appState.viewBackgroundColor).toBe('#ffffff');
  expect(by(scene, 'ab').startBinding?.elementId).toBe('a');
  expect(by(scene, 'a-label').text).toBe('Draft 草稿');
});

test('a scene is put back the way Excalidraw packs it', async () => {
  const scene = await real();
  const written = await writeScene(REAL, scene);
  expect(await readScene(written)).toEqual(scene);
  const outer = JSON.parse(atob(/<!-- payload-start -->(.+?)<!-- payload-end -->/.exec(written)![1]!));
  expect(outer).toMatchObject({ version: '1', encoding: 'bstring', compressed: true });
  expect(written.match(/<metadata>/g)).toHaveLength(1);
  // Into a picture that had none.
  const plain = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect/></svg>';
  expect(await readScene(plain)).toBeNull();
  expect(await readScene(await writeScene(plain, scene))).toEqual(scene);
  expect((await readScene(await packed(sceneOf([box]), false)))!.elements).toEqual([box]);
});

test('a payload that is broken or out to do harm is refused', async () => {
  for (const svg of [
    REAL.replace('<!-- payload-end -->', ''),
    REAL.replace(/(payload-start -->.{40})/, '$1!!!'),
    REAL.replace(/(payload-start -->.{200}).{80}/, '$1'),
    await packed('{"type":"excalidraw"'),
    await packed('{"type":"other","elements":[]}'),
    await packed(sceneOf([box, box])),
    await packed(sceneOf([{ ...box, x: '1' }])),
    await packed(sceneOf([{ ...box, width: 1e300 }])),
    await packed(sceneOf([{ ...box, type: 'line', points: [[0]] }])),
    await packed(sceneOf(Array.from({ length: LIMITS.elements + 1 }, (_, i) => ({ ...box, id: String(i) })))),
    await packed(sceneOf([], { f: { dataURL: 'javascript:alert(1)' } })),
    await packed(sceneOf([{ ...box, type: 'arrow', points: [[0, 0]], endArrowhead: 1 }])),
    await packed(sceneOf([{ ...box, type: 'frame', name: {} }])),
    await packed(sceneOf([{ ...box, type: 'text', text: 'a', fontFamily: 'constructor' }])),
    // Little to send, and much once unpacked.
    await packed(' '.repeat(LIMITS.json + 1)),
    'x'.repeat(LIMITS.svg + 1),
  ]) await expect(readScene(svg)).rejects.toBeInstanceOf(BadScene);
});

test('a scene is drawn without a browser, as large as Excalidraw draws it, and keeps the scene', async () => {
  const scene = await real();
  const svg = await drawScene(scene);
  const root = parsed(svg).documentElement;
  expect([root.getAttribute('width'), root.getAttribute('height')]).toEqual(['500', '100']);
  expect([...root.querySelectorAll('text')].map((t) => t.textContent)).toEqual(['Draft 草稿', 'Review']);
  expect(await readScene(svg)).toEqual(scene);
  expect(parsed(pictureOf({ elements: [], files: {}, appState: {} })).documentElement.getAttribute('width')).toBe('20');
});

test('every kind is drawn, and nothing in a scene gets out of its place', () => {
  const evil = '"><script>alert(1)</script>\u0001\ud800';
  const all = (type: string, more: Partial<Element> = {}): Element => ({
    id: `${type}${evil}`, type, x: 0, y: 0, width: 100, height: 60, angle: 0.5, strokeColor: evil, backgroundColor: 'url(http://a.example/x)',
    strokeStyle: 'dashed', opacity: 50, roundness: { type: 3 }, points: [[0, 0], [50, 40], [100, 0]], ...more,
  });
  const scene: Scene = {
    appState: { viewBackgroundColor: evil },
    files: { ok: { id: 'ok', mimeType: 'image/png', dataURL: `data:image/png;base64,AA==${evil}` }, bad: { id: 'bad', mimeType: 'text/html', dataURL: 'javascript:1' } },
    elements: [
      all('frame', { name: evil }),
      all('rectangle', { frameId: `frame${evil}`, fillStyle: 'cross-hatch', backgroundColor: '#f00' }),
      all('ellipse', { fillStyle: 'hachure', backgroundColor: 'red' }),
      all('diamond'),
      all('arrow', { startArrowhead: 'dot', endArrowhead: 'triangle' }),
      all('line', { roundness: null }),
      all('freedraw', { simulatePressure: true }),
      all('text', { text: `${evil}\nשלום`, fontSize: 20, fontFamily: 5 }),
      all('image', { fileId: 'ok', scale: [-1, 1], crop: { x: 1, y: 1, width: 5, height: 5, naturalWidth: 10, naturalHeight: 10 } }),
      { ...all('image', { fileId: 'bad' }), id: 'other' },
      { ...all(evil), id: 'unknown' },
    ],
  };
  const svg = pictureOf(scene);
  const document = parsed(svg);
  expect(document.querySelector('script')).toBeNull();
  expect(svg).not.toContain('a.example');
  expect(svg).not.toContain('javascript:');
  expect(svg).not.toContain('NaN');
  expect(document.querySelectorAll('pattern')).toHaveLength(2);
});

test('an agent reads a board in a few words', async () => {
  expect(describeScene(await real())).toEqual([
    { id: 'a', type: 'rectangle', text: 'Draft 草稿', x: 0, y: 0, width: 160, height: 80 },
    { id: 'b', type: 'ellipse', text: 'Review', x: 320, y: 0, width: 160, height: 80 },
    { id: 'ab', type: 'arrow', x: 166, y: 40, width: 149, height: 0, from: 'a', to: 'b' },
  ]);
});

test('what is changed is counted up, and the rest stays byte for byte', async () => {
  const scene = await real();
  const { scene: after } = changeScene(scene, { set: [{ id: 'b', fill: '#ffc9c9', stroke: '#e03131' }] });
  expect(by(after, 'b')).toMatchObject({ backgroundColor: '#ffc9c9', strokeColor: '#e03131', version: by(scene, 'b').version! + 1 });
  expect(by(after, 'b').versionNonce).not.toBe(by(scene, 'b').versionNonce);
  expect(by(after, 'b-label').strokeColor).toBe('#e03131');
  for (const id of ['a', 'a-label', 'ab']) expect(JSON.stringify(by(after, id))).toBe(JSON.stringify(by(scene, id)));
  // To say what is so already changes nothing.
  expect(changeScene(scene, { set: [{ id: 'a', x: 0, y: 0, width: 160, text: 'Draft 草稿' }] }).scene.elements).toEqual(scene.elements);
});

test('arrows and labels follow their shapes', async () => {
  const scene = await real();
  const { scene: after } = changeScene(scene, { set: [{ id: 'b', x: 0, y: 300 }] });
  const arrow = by(after, 'ab');
  const end = arrow.points!.at(-1)!;
  // Straight down, from just under the one to just over the other.
  expect([Math.round(arrow.y), Math.round(arrow.y + end[1])]).toEqual([expect.closeTo(85, -1), expect.closeTo(295, -1)]);
  expect(Math.abs(end[0])).toBeLessThan(1);
  expect(arrow.endBinding).toMatchObject({ elementId: 'b', focus: 0 });
  expect(by(after, 'b-label').x - by(scene, 'b-label').x).toBe(-320);
  expect(by(after, 'b-label').width).toBe(by(scene, 'b-label').width);
});

test('a box is made large enough for what it is to say', async () => {
  const scene = await real();
  const { scene: after } = changeScene(scene, { set: [{ id: 'a', text: '这是一段很长的说明文字，一行放不下，需要换行，盒子也要变高才行' }] });
  const [a, label] = [by(after, 'a'), by(after, 'a-label')];
  expect(label.text!.split('\n').length).toBeGreaterThan(2);
  expect(label.originalText).toBe('这是一段很长的说明文字，一行放不下，需要换行，盒子也要变高才行');
  expect(label.width).toBeLessThanOrEqual(a.width - 10);
  expect(a.height).toBeGreaterThanOrEqual(label.height + 10);
  expect(label.y).toBeGreaterThan(a.y);
  expect(wrap('one two three', 60, 10)).toBe('one two\nthree');
  expect(wrap('abcdefghij', 30, 10)).toBe('abcde\nfghij');
});

test('things are added, joined, labelled and removed by id', async () => {
  const scene = await real();
  const { scene: after, added } = changeScene(scene, {
    add: [
      { type: 'arrow', id: 'bc', from: 'b', to: 'c', text: 'yes' },
      { type: 'diamond', id: 'c', x: 640, y: -10, text: 'Ship?', fill: '#ffec99' },
      { type: 'text', x: 0, y: 150, text: 'Note' },
    ],
  });
  expect(added.slice(1)).toEqual([expect.any(String), 'bc']);
  expect(texts(after)).toMatchObject({ c: 'Ship?', bc: 'yes', [added[1]!]: 'Note' });
  expect(describeScene(after).find((e) => e.id === 'bc')).toMatchObject({ from: 'b', to: 'c' });
  expect(by(after, 'b').boundElements).toContainEqual({ type: 'arrow', id: 'bc' });
  const indices = after.elements.map((e) => e.index!);
  expect(indices).toEqual([...new Set(indices)].sort());

  const { scene: less } = changeScene(after, { remove: ['b'] });
  expect(less.elements.map((e) => e.id)).not.toContain('b');
  expect(less.elements.map((e) => e.id)).not.toContain('b-label');
  expect(by(less, 'ab').endBinding).toBeNull();
  expect(by(less, 'bc').startBinding).toBeNull();
  expect(by(less, 'ab').startBinding?.elementId).toBe('a');
  // Taking a label off leaves the box.
  const bare = changeScene(scene, { set: [{ id: 'a', text: '' }] }).scene;
  expect(by(bare, 'a').boundElements).toEqual([{ type: 'arrow', id: 'ab' }]);
  expect(by(bare, 'a-label')).toBeUndefined();
});

test('what cannot be done is said, with the ids that are not there', async () => {
  const scene = await real();
  expect(() => changeScene(scene, { remove: ['nope'], set: [{ id: 'gone' }], add: [{ type: 'arrow', from: 'a', to: 'lost' }] })).toThrow('nope, gone, lost');
  expect(() => changeScene(scene, { remove: ['a'], set: [{ id: 'a', x: 1 }] })).toThrow('No element with id a');
  for (const changes of [
    { set: [{ id: 'ab', x: 5 }] },
    { set: [{ id: 'a', fill: 'url(#x)' }] },
    { set: [{ id: 'a', x: Number.NaN }] },
    { add: [{ type: 'rectangle' as const, id: 'a' }] },
    { add: [{ type: 'arrow' as const, from: 'a', to: 'a' }] },
  ]) expect(() => changeScene(scene, changes)).toThrow(BadChange);
  expect([indexAfter(null), indexAfter('a0'), indexAfter('az'), indexAfter('bzz')]).toEqual(['a0', 'a1', 'b00', 'c000']);
});

test('the person moves a box while the agent renames and recolours it: both stay', async () => {
  const base = await real();
  const mine = changeScene(base, { set: [{ id: 'b', x: 320, y: 200 }] }).scene;
  const theirs = changeScene(base, { set: [{ id: 'b', text: 'Edit' }, { id: 'a', fill: '#b2f2bb' }] }).scene;
  const merged = mergeScenes(base, mine, theirs);
  expect(texts(merged)).toEqual({ a: 'Draft 草稿', b: 'Edit' });
  expect([by(merged, 'b').y, by(merged, 'a').backgroundColor]).toEqual([200, '#b2f2bb']);
  // The label is in the box, and the arrow goes to where the box is now.
  expect(by(merged, 'b-label').y).toBeGreaterThan(200);
  expect(by(merged, 'ab').y + by(merged, 'ab').points!.at(-1)![1]).toBeGreaterThan(150);
});

test('each side keeps what only it did, and the person wins where both did', async () => {
  const base = await real();
  const mine = changeScene(base, { add: [{ type: 'rectangle', id: 'mine', x: 0, y: 200 }], set: [{ id: 'a', text: 'Mine' }] }).scene;
  const theirs = changeScene(base, {
    add: [{ type: 'rectangle', id: 'theirs', x: 200, y: 200 }, { type: 'arrow', id: 'at', from: 'a', to: 'theirs' }],
    set: [{ id: 'a', text: 'Theirs' }],
    remove: ['b'],
  }).scene;
  const merged = mergeScenes(base, mine, theirs);
  expect(merged.elements.map((e) => e.id).sort()).toEqual(['a', 'a-label', 'ab', 'at', 'mine', 'theirs']);
  expect(texts(merged).a).toBe('Mine');
  expect(by(merged, 'ab').endBinding).toBeNull();
  expect(by(merged, 'a').boundElements!.map((one) => one.id).sort()).toEqual(['a-label', 'ab', 'at']);
  // What the person took away stays away, unless only the other changed it.
  const without = changeScene(base, { remove: ['b'] }).scene;
  expect(mergeElements(base.elements, without.elements, base.elements).map((e) => e.id)).toEqual(['a', 'ab', 'a-label']);
  expect(mergeElements(base.elements, base.elements, without.elements).map((e) => e.id)).toEqual(['a', 'ab', 'a-label']);
  expect(mergeElements(base.elements, base.elements, base.elements)).toEqual(base.elements);
});

test('a label put by one side on a box that the other removed stays as words of its own', async () => {
  const base = changeScene(await real(), { set: [{ id: 'a', text: '' }] }).scene;
  const mine = changeScene(base, { remove: ['a'] }).scene;
  const theirs = changeScene(base, { set: [{ id: 'a', text: 'Kept' }] }).scene;
  const merged = mergeElements(base.elements, mine.elements, theirs.elements);
  expect(merged.filter((e) => e.type === 'text').map((e) => [e.originalText, e.containerId])).toContainEqual(['Kept', null]);
  expect(merged.some((e) => e.id === 'a')).toBe(false);
});

test('two labels for one box: the person\'s stays on it', async () => {
  const base = changeScene(await real(), { set: [{ id: 'a', text: '' }] }).scene;
  const [mine, theirs] = ['Mine', 'Theirs'].map((text) => changeScene(base, { set: [{ id: 'a', text }] }).scene);
  const merged = mergeElements(base.elements, mine!.elements, theirs!.elements);
  const by2 = Object.fromEntries(merged.filter((e) => e.type === 'text').map((e) => [e.originalText, e.containerId]));
  expect(by2).toMatchObject({ Mine: 'a', Theirs: null });
});

test('a bend that the person put into an arrow is their own work', async () => {
  const base = await real();
  const mine = base.elements.map((e) => (e.id === 'ab' ? { ...e, points: [[0, 0], [70, 50], e.points![1]!] as [number, number][], version: e.version! + 1, versionNonce: 1 } : e));
  const theirs = changeScene(base, { set: [{ id: 'ab', stroke: '#e03131' }] }).scene.elements;
  expect(by(mergeElements(base.elements, mine, theirs), 'ab').points).toHaveLength(3);
  // Moving a box only drags an end along, which gives way to what the other said of the arrow.
  const moved = changeScene(base, { set: [{ id: 'b', y: 100 }] }).scene.elements;
  const merged = mergeElements(base.elements, moved, theirs);
  expect(by(merged, 'ab').strokeColor).toBe('#e03131');
  expect(by(merged, 'ab').points![1]![1]).toBeGreaterThan(30);
});

test('a label in a frame goes with the frame once, and one given there is in it too', () => {
  const frame = { id: 'f', type: 'frame', x: 0, y: 0, width: 400, height: 300 };
  const held = { id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 60, frameId: 'f', groupIds: ['g'], boundElements: [{ id: 't', type: 'text' }] };
  const tag = { id: 't', type: 'text', x: 10, y: 10, width: 40, height: 20, text: 'hi', originalText: 'hi', containerId: 'a', frameId: 'f' };
  const moved = changeScene({ elements: [frame, held, tag], files: {}, appState: {} }, { set: [{ id: 'f', x: 100 }] }).scene;
  expect(moved.elements.map((e) => e.x)).toEqual([100, 100, 110]);
  const given = changeScene({ elements: [frame, { ...held, boundElements: [] }], files: {}, appState: {} }, { set: [{ id: 'a', text: 'new' }] }).scene;
  expect(given.elements.at(-1)).toMatchObject({ type: 'text', frameId: 'f', groupIds: ['g'] });
});

test('words that name the payload are words, in a drawing and in the picture of a board', async () => {
  const said = 'payload-type:application/vnd.excalidraw+json';
  expect(await readScene(`<svg xmlns="http://www.w3.org/2000/svg"><text>${said}</text></svg>`)).toBeNull();
  const scene: Scene = { elements: [{ id: 't', type: 'text', x: 0, y: 0, width: 400, height: 20, text: `<!-- ${said} -->` }], files: {}, appState: {} };
  expect((await readScene(await drawScene(scene)))!.elements[0]!.text).toBe(`<!-- ${said} -->`);
});

test('a change to a large board does not take long, however long it is', () => {
  const many: Scene = { elements: Array.from({ length: LIMITS.elements }, (_, i) => ({ id: String(i), type: 'rectangle', x: 0, y: 0, width: 100, height: 60 })), files: {}, appState: {} };
  const long = Array.from({ length: LIMITS.elements + 1 }, () => '0');
  expect(() => changeScene(many, { remove: long })).toThrow(BadChange);
  expect(() => changeScene(many, { set: long.map((id) => ({ id })) })).toThrow(BadChange);
  const began = performance.now();
  changeScene(many, { set: long.slice(1).map((id) => ({ id, stroke: 'red' })) });
  wrap('a '.repeat(200_000), 30_000, 20);
  expect(performance.now() - began).toBeLessThan(2000);
});

test('what an agent adds takes after what is on the board', () => {
  const look = { strokeColor: '#3366cc', backgroundColor: '#eef4ff', strokeWidth: 1, roughness: 0 };
  const start: Scene = { elements: [], files: {}, appState: {} };
  const first = changeScene(start, { add: [{ type: 'rectangle', id: 'a', text: 'One' }, { type: 'rectangle', id: 'b', x: 400, text: 'Two' }, { type: 'arrow', id: 'e', from: 'a', to: 'b' }] }).scene;
  // As a person or a drawing left them.
  const drawn: Scene = { ...first, elements: first.elements.map((e) => (e.type === 'text' ? { ...e, fontSize: 14, strokeColor: '#111111' }
    : e.type === 'arrow' ? { ...e, strokeColor: '#888888', strokeWidth: 1, endArrowhead: 'triangle' } : { ...e, ...look, width: 190, height: 56 })) };
  const after = changeScene(drawn, { add: [{ type: 'rectangle', id: 'c', y: 200, text: 'Three' }, { type: 'arrow', id: 'f', from: 'b', to: 'c' }] }).scene;
  expect(by(after, 'c')).toMatchObject({ ...look, width: 190, height: 56 });
  expect(after.elements.find((e) => e.containerId === 'c')).toMatchObject({ fontSize: 14, strokeColor: '#111111' });
  expect(by(after, 'f')).toMatchObject({ strokeColor: '#888888', strokeWidth: 1, endArrowhead: 'triangle' });
});
