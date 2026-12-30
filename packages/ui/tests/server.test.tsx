import { expect, test } from 'bun:test';
import { renderToString } from 'react-dom/server';

import { figureIn } from '../src/Figure.tsx';
import { Avatar, Badge, Banner, Button, Check, Choose, Figure, GlassBar, Group, Item, Items, lettersOf, Menu, Meter, Notes, Over, Pop, Quote, Segments, Slide, Stages, SwitchRow, Table, Tile, useMedia } from '../src/index.ts';

function Wide() { return useMedia('(min-width: 1px)') ? 'wide' : 'not known'; }
const none = () => {};

test('what stands on a page from the start can be drawn on a server', () => {
  const html = renderToString(<>
    <Group name="Writing"><SwitchRow icon="focus" name="Focus" on onChange={none} /></Group>
    <Segments label="List" value="a" options={[['a', 'Full'], ['b', 'Compact']]} onChange={none} />
    <Choose label="List" value="a" options={[['a', 'Full'], ['b', 'Compact']]} onChange={none} />
    <Slide label="Width" value={36} least={28} most={48} step={1} onChange={none} />
    <Pop label="Menu" button={(props) => <Button icon="more" label="More" {...props} />}>{(close) => <Menu items={[]} onDone={close} />}</Pop>
    <Menu items={[{ id: 'a', label: 'Rename', run: none }]} onDone={none} />
    <GlassBar label="Places" current="a" page="a" tabs={[{ id: 'a', label: 'Posts', icon: 'text', run: none }]} />
    <Figure label="Corner" value={8} least={0} most={99} unit="°" onChange={none} />
    <Tile><Items divided><li><Item lead={<Avatar name="Moss Keller" />} note="Writes">Moss</Item></li><li><Item lead={<Check on label="Ticked" />}>Ticked</Item></li></Items></Tile>
    <Badge tone="green">Ready</Badge><Banner tone="red" title="Careful">Twice</Banner><Quote who="Keller">Rain</Quote>
    <Table rows={[['Day', 'Read'], ['Monday']]} widths={[70, 30]} />
    <Wide /><Over /><Notes />
  </>);
  for (const word of ['Focus', 'Compact', 'More', 'Rename', 'Posts', 'value="8°"', 'MK', 'Writes', 'aria-checked="true" aria-disabled="true" aria-label="Ticked"', 'data-tone="red"', 'Keller', 'width:70.00%', 'not known', 'role="status"']) expect(html).toContain(word);
});

test('of a name its first letters are left, and of one in Han the first', () => {
  expect(['Moss Keller', 'ada', ' Ana  Maria de Souza ', '雨', '山田 太郎', '🐟 fish', ''].map(lettersOf)).toEqual(['MK', 'A', 'AS', '雨', '山', '🐟F', '']);
});

test('what is being done is the first that is not done, once anything is', () => {
  const at = (...done: boolean[]) => [...renderToString(<Stages of={done.map((one, on) => ({ said: String(on), done: one }))} />).matchAll(/<li([^>]*)>/gu)].findIndex(([, said]) => said!.includes('aria-current'));
  expect([at(true, false, true, false), at(true, true, false), at(false, false), at(false, true), at(true, true), at()]).toEqual([1, 2, -1, -1, -1, -1]);
});

test('no share is under nothing or over the whole, and a row that is too short has empty cells', () => {
  expect([-5, 40, 140].map((part) => renderToString(<Meter part={part} />).match(/width:([\d.]+)%/u)![1])).toEqual(['0', '40', '100']);
  expect(renderToString(<Table rows={[['a', 'b'], ['c']]} />).match(/<t[hd][ >]/gu)).toHaveLength(4);
});

test('a number is read as people type it', () => {
  for (const [typed, value] of [['12', 12], ['1,200', 1200], ['-1,234,567.5', -1_234_567.5], ['0,5', 0.5], ['1,5', 1.5], ['−5', -5], ['－５', -5], ['１２', 12], ['1 200', 1200], ['45°', 45]] as const) expect([typed, figureIn(typed, '°')]).toEqual([typed, value]);
  for (const typed of ['', ' ', '°', 'wide', '1,2,3', '--1']) expect([typed, figureIn(typed, '°')]).toEqual([typed, null]);
});
