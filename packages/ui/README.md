# @tuuhub/inkstone/ui

What [Inkstone](https://github.com/TuuHub/inkstone) looks like, for the app and for any page that wants to look the same: measures and colours as CSS custom properties, and parts for React. Calm, warm greys, light and dark, made for Chinese and Latin letters side by side. A menu that hangs on its button on a desk and on a tablet comes up from below on a phone.

```sh
npm install @tuuhub/inkstone react react-dom
```

`bun run gallery` in the root of the repository shows every measure and part on one page.

```tsx
import { Button, Menu, Notes, Over, Pop, say, sure } from '@tuuhub/inkstone/ui';
import '@tuuhub/inkstone/ui/style.css';

<Pop label="Menu" button={(props) => <Button icon="more" label="More" {...props} />}>
  {(close) => <Menu onDone={close} items={[
    { id: 'name', label: 'Rename', icon: 'pencil', keys: 'R', run: rename },
    { id: 'remove', label: 'Delete', icon: 'trash', danger: true, apart: true, run: () => void remove() },
  ]} />}
</Pop>

const remove = async () => {
  if (await sure('Delete “Rain Check”?', 'Delete')) say('Deleted', { action: { label: 'Undo', run: undo } });
};

// Once, at the end of the page: what `sure`, `openMenu` and `say` open.
<Over /><Notes />
```

React 19 or newer. The parts run in the browser, and what they draw first can be drawn on a server.

## The sheets

| | |
| --- | --- |
| `style.css` | All three below, for a page that begins with nothing |
| `tokens.css` | Every measure and colour, and nothing that is drawn. Enough by itself for a page without React |
| `base.css` | Takes away the look a browser gives buttons, fields and headings. The parts stand on it |
| `parts.css` | How the parts look |

The classes have short names (`button`, `menu`, `row`), so a page with classes of its own looks through `parts.css` first. What a page adds comes after these sheets. Letters are set in Inter and Geist Mono where the page has them, and in the system's own otherwise.

## The parts

| | |
| --- | --- |
| `Button`, `Switch`, `Segments`, `Choose` | Pressing, and choosing one of several: side by side while they are few, behind a button when they are not |
| `Pop`, `Hang` | Something that hangs on a button, or on any place in the page |
| `Menu`, `Picker` | What can be done, with its keys, and a list that is searched while somebody types |
| `Dialog`, `sure`, `pickDay` | A window over the page, a question before what cannot be taken back, a day |
| `say` | What just happened, with a way to undo it |
| `openMenu` | The menu under the right button. What it is about carries `data-opened` meanwhile, to stay lit |
| `tip`, `signOf` | What a button does and its keys, or what a sign means, while the pointer rests there. Drawn by `Over`, one for the whole page |
| `Group`, `SetRow`, `SwitchRow` | Settings: cards of rows with a name on the left. On a phone what does not fit beside its name goes under it |
| `Pics`, `Pic`, `Slide`, `Figure` | Choosing by how something looks, a number along a line, and one that is typed |
| `Tile`, `Items`, `Item`, `Table`, `Quote` | A card, and what stands on one: a list, somebody or something with a note, a table, what somebody said |
| `Badge`, `Banner`, `Meter`, `Stages`, `Check`, `Avatar` | How something stands, in a word or for everybody to see, how far it is, what is done of it, and who. What stands in something with a `data-tone` has its colour |
| `GlassBar` | A phone's bar at the foot of the page: a few places, and the one thing that is made most. It draws back while somebody reads on. Its lens can be dragged |
| `Calendar`, `Clock`, `DayTime` | A day out of a month, a time, and both. The week begins as it does where the reader lives |
| `Colour`, `Emojis` | Picking a colour or an emoji |
| `Icon`, `Keys` | Some hundred signs drawn with one line, and keys as they stand on this keyboard |

### On a phone

A page asks `useMedia(NARROW)` whether to put `GlassBar` there, and leaves room under what scrolls: `--bar-edge` + `--bar-high` + `--space-3`. `boxes` is a selector for what else scrolls than the page itself. A button that floats over the top of a page takes the class `glass`. Both take effect up to 860px wide.

Safari bends no light behind an element, so the glass is blur, colour and a lit rim. Whoever asks for less transparency gets a plain ground.

## Six rules

1. **Say a value once.** Colours, room, corners, letters, shadows, layers and time are in `tokens.css`. A part takes them by name.
2. **Room goes in steps of 4.** 2px is only for inside a control.
3. **Corners inside corners.** What lies inside is less round, by just the room between them. Put `.nest` on what holds the others, set `--round` and `--pad`, and the rest is worked out. In a card of rows, what is pressed at the end of one is as far from the side as from the line above it: 8 under a finger, 10 on a desk. Words end at 16, where all words end.
4. **One part for every screen.** A menu hangs on its button on a desk and on a tablet, and comes up from below on a phone (`SHEET`, up to 640px). What can be pressed on a phone is at least `--size-touch` high.
5. **An icon follows the words beside it.** It takes `--icon`, a quarter larger than their letters, and an arrow after a name (`small`) takes `--icon-small`. No icon has a size of its own. Where one stands alone, its place sets `--icon`.
6. **Say it once, and with a sign where a sign is enough.** A word takes several times the room of an icon. In a row of a list a face stands for a name, a sign for a state, and what the heading over it says is left out. The words are said while the pointer rests on it (`signOf`), and to whoever listens.
7. **Colour is for how something stands.** `--yellow` and `--orange` are under way, `--green` is ready or done, `--blue` is on its way out, `--red` went wrong, and grey asks for nothing. They are for signs, not for words, and never the only difference: each sign has a shape of its own.
8. **Look for a part before drawing one.** When none fits, add it here first.
9. **Letters are set by what they are.** Latin ones stand closer the larger they are (`--track-name`, `--track-head`, `--track-title`), headings in them break into even lines and paragraphs do not end in one word alone. Han and kana fill a square each and keep it, so all of this goes by `lang` on the words themselves.

## Buttons and other controls

A button, a field, a chip or a row of segments says only how high it is, `--h`. The rest follows, with an eighth of the height as the unit:

| | | 24 | 28 | 32 | 36 | 40 | 44 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Letters | h/4 + 6 | 12 | 13 | 14 | 15 | 16 | 17 |
| Corner | 2 of 8 | 6 | 7 | 8 | 9 | 10 | 11 |
| Between icon and words | 2 of 8 | 6 | 7 | 8 | 9 | 10 | 11 |
| Sides | 3 of 8 | 9 | 10.5 | 12 | 13.5 | 15 | 16.5 |

The letters and sides are those of [Adobe Spectrum](https://github.com/adobe/spectrum-design-data) (20, 24, 32, 40 and 48 high with letters of 11, 12, 14, 16 and 18), and the last column has the 44 and 17 that Apple gives a finger. Corners differ from system to system; a quarter is what a row inside a menu has already.

- What lies inside something round is less round by the room between them, whatever its height.
- A capsule (`.pill`, and a tag, `.chip`) has half its height at the sides, so that words begin where the curve ends.
- On a desk a button is 28 high, and 32 beside a setting or at the end of a dialog. By finger it is 36 in a row, and 44 at the end of a sheet.
- To change the size of a button set `--h` where it stands, and never its height, letters or padding.
- What one sees at rest stands at the edge of the column: the border or ground of a capsule, a tag, a card or a chosen tab, and not the sign or the words in it. Only what has no edge until somebody points at it is moved out by its sides, so that its words stand there.

## Rows

The height of a row, its letters, its icon and the room at its sides belong together. A tall row with small letters looks empty.

| Row | Height | Letters | Icon | Between | At the sides |
| --- | --- | --- | --- | --- | --- |
| Menu, sidebar | 32 | 13 `--font-ui` | 16 | 8 | 8 |
| Settings | 52 | 14 `--font-row` | 18 | 12 | 16 |
| Sidebar, by finger | 44 | 16 `--font-touch-row` | 20 | 12 | 8 |
| Menu, by finger | 48 | 17 `--font-touch` | 21 | 12 | 12 |

## Under the pointer

- A control lights up at once and goes out over `--fade-out`. That is said once for every button, link and field, so a new one needs nothing but its colour.
- Rows that lie close together go out at once too. With a trail behind the pointer it is not clear which one is meant.
- On the way from a row to the menu beside it, the pointer may cross other rows: as long as it comes nearer, that menu stays. Whoever only passes by a row opens nothing.
- What a button does is said after half a second, and on the one beside it at once. A key, a press or scrolling takes it away. No `title`: the browser's own comes late and looks like nothing else here. A name too long for its place (`.row-label`, or anything with `data-whole`) is said in full, and only then.
- In a list, ask `moved(event)` before the pointer takes a row: one that scrolls by under a resting pointer is not meant.

## Words

The parts say a few words by themselves, in English. In another language, say them once before anything is drawn:

```ts
import { speak } from '@tuuhub/inkstone/ui';

speak({ cancel: 'Annuler', none: 'Aucune' });
```

## Colours of your own

The names stay, the values can be others:

```css
@import '@tuuhub/inkstone/ui/style.css';

:root {
  --accent: light-dark(#7a4a2b, #d9a582);
  --radius-m: 8px;
}
```

`ink-3` is the palest that words may be: 4.5:1 on `ground`, `page` and `raise`.

Light and dark go by the system. `data-theme="light"` or `"dark"` on `<html>` says otherwise, and `--type: 1.13` there makes all letters larger.

## Licence

MIT.
