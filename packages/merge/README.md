# @tuuhub/inkstone/merge

Two people change the same thing, and neither has seen what the other did. This
brings both together, and tells you what could not stand, so that you can show it.
Made for writing, in any language: words count whole, and Chinese and Japanese are
read sign by sign.

It has two halves. One is for records, such as a post with its title and tags, and
needs nothing else. The other is for texts that are [Yjs](https://yjs.dev) documents, and
needs `yjs`.

```sh
npm install @tuuhub/inkstone
```

## Records

```ts
import { createMerge } from '@tuuhub/inkstone/merge';

const { mergeRecord } = createMerge({
  kindOf: (field) => (field === 'tags' ? 'list' : field === 'title' ? 'text' : undefined),
});

mergeRecord(
  { title: 'Soup', tags: ['food'] }, // what I had before me
  { title: 'Good soup', tags: ['food', 'winter'] }, // what I made of it
  { title: 'Soup for two', tags: ['food', 'easy'] }, // what stands there by now
).set;
// { title: 'Good soup for two', tags: ['food', 'easy', 'winter'] }
```

| Kind | |
| --- | --- |
| `list` | Put in and taken out thing by thing, in the order of whoever changed it. What two did to one thing in it is brought together as well. A thing is known by its `id` or `key`, or by what `nameOf` says. |
| `text` | Word by word. |
| `lines` | Line by line, for CSS or code, and word by word within one line. |
| none | One choice. The later one stands. |

`set` is what to write. Where both rewrote the same words, mine stand, and `over` has
theirs. With a fourth argument, `mergeRecord(was, mine, theirs, () => true)`, I give way
instead, as a script should to a person, and `kept` names the fields where that happened.

For a single text there is `mergeText(was, mine, theirs)`. It answers `null` where both
rewrote the same words:

```ts
import { mergeText } from '@tuuhub/inkstone/merge';

mergeText('怎么煮面', '我怎么煮面', '怎么煮好面'); // '我怎么煮好面'
mergeText('Soup', 'Broth', 'Stew'); // null
```

Where neither may lose a word, `mergeKept(was, mine, theirs)` puts both where both rewrote the same, and
says so in `both`. `edits(was, now)` says what to delete and insert to get from one to the other, without
touching a line or word that stays, as for a `Y.Text`.

And `follow(was, now)` tells which paragraph is still which after somebody has written on, so
that a comment or a recording stays with its own. For each one now there is the place it had
before, or `null` where it is new:

```ts
import { follow } from '@tuuhub/inkstone/merge';

follow(['The rain falls on the town', 'x'], ['New here', 'x', 'The rain fell on the old town']); // [null, 1, 0]
```

## Yjs documents

Yjs brings any two copies of a document together, and every letter survives. Two things
still go wrong for people. A paragraph that one deletes takes along what the other was
writing in it. And two who rewrite one sentence apart get both versions, letter by letter,
in one another.

```ts
import * as Y from 'yjs';
import { overruledBy, reconcile } from '@tuuhub/inkstone/merge/yjs';
```

**Something was lost.** Apply an update through `overruledBy` and it says whether
something went that its writer had never seen:

```ts
const before = Y.encodeStateAsUpdate(doc);
const { gone } = overruledBy(doc, [update], () => Y.applyUpdate(doc, update));
if (gone) keepVersion(before);
```

What its writer had read and then deleted does not count. `takesAway(update)` is a quick
look at whether an update deletes anything at all. `lostIn(updates)` finds the same in
updates that are already stored, and gives back the text as it was before each.
Where `overruledBy` says `unborn`, what came was written in something `doc` had thrown out
already: `lostOnArrival(doc, [update], stored)` gives back the text with it.

A change your own code makes should say no more than what it did, so take it from
`changeIn(doc, work)`. `Y.encodeStateAsUpdate(doc, vector)` names all that is gone from the
text, and what nobody has read yet then looks as if it had been taken out on purpose.

**Two wrote apart.** When somebody comes back with changes of their own, `reconcile`
makes whole sentences of it:

```ts
const mine = Y.encodeStateAsUpdate(doc); // before theirs comes in
Y.applyUpdate(doc, theirs);
const came = Y.encodeStateAsUpdate(doc, theirVector); // what I send
const { change, wished, left } = reconcile(mine, theirs, came, 'mine');
```

| | |
| --- | --- |
| `change` | An update to apply on both sides after `came`, or `null`. |
| `wished` | The whole text with what had to give way in place of what stands, to lay beside it. |
| `left` | Something that was written has no place in either. Keep a version. |

A paragraph that was split, joined or turned into a heading takes along what the other one
wrote in it. Done twice, it changes nothing more. Best done in one place, such as your
server, which sends `change` to everybody.

The text is looked for under `default`, as in Tiptap. For another name, such as the one
of y-prosemirror, pass `{ field: 'prosemirror' }` last.

## How it is tried

Thousands of random edits by two people, in `tests/meetings.ts`, after which every word must
be in the text or beside it, and none may be there that nobody wrote. It is what keeps
[Inkstone](https://github.com/TuuHub/inkstone) from losing anything when people write
offline.
