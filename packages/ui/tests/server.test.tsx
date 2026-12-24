import { expect, test } from 'bun:test';
import { renderToString } from 'react-dom/server';

import { Button, Choose, GlassBar, Group, Menu, Notes, Over, Pop, Segments, Slide, SwitchRow, useMedia } from '../src/index.ts';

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
    <Wide /><Over /><Notes />
  </>);
  for (const word of ['Focus', 'Compact', 'More', 'Rename', 'Posts', 'not known', 'role="status"']) expect(html).toContain(word);
});
