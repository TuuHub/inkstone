import type { Mistakes } from '../models.ts';
const DISK = 'src/client/sync/disk.ts';
const FILES = 'src/client/sync/files.ts';
const GUEST = 'src/client/guest.ts';
const TEXT = 'src/client/outside/text.ts';
const LIBRARY = 'src/client/library.tsx';
const TURN = 'src/client/outside/turn.ts';
const SOURCE = 'src/client/editor/source-shared.ts';
const DESK = 'src/client/desk-kept.ts';

export default {
  mistakes: [
    // All that a tab wrote is called saved, also what it wrote after what was sent.
    { model: 'disk.tear.ts', file: DISK, right: 'filter(([tab, number]) => !(number <= (sent[tab] ?? 0))));', wrong: 'filter(([tab]) => !(tab in sent)));', finds: 'what-is-unsent-stays-marked' },
    // A text is let go with what is still to be sent in it.
    { model: 'disk.tear.ts', file: DISK, right: 'const open = strike(meta?.open ?? {}, sent);', wrong: 'const open = strike({}, sent);', finds: 'no-word-is-lost' },
    // The text was let go by another tab, and only the last change goes in, which is no use without the rest.
    { model: 'disk.tear.ts', file: DISK, right: 'const all = there.result && this.isTrusted(meta) ? undefined : whole?.();', wrong: 'const all = there.result ? undefined : whole?.();', finds: 'the-text-kept-is-whole' },
    // What the shelf has no room for on the way out is not put anywhere.
    { model: 'disk.tear.ts', file: DISK, right: 'if (this.shelve(key, row)) this.putLate.add(key); else over.push([key, row]);', wrong: 'if (this.shelve(key, row)) this.putLate.add(key);', finds: 'no-word-is-lost' },
    // What is put by now takes the place of what was put by before.
    { model: 'disk.tear.ts', file: DISK, right: 'meta.put([...(before.result as Shut[] | undefined ?? []), ...shut], SHUT); };', wrong: 'meta.put(shut, SHUT); };', finds: 'no-word-is-lost' },
    // Another library takes this one's place, and what was put by for its writer goes with the old one.
    { model: 'disk.tear.ts', file: DISK, right: 'if (shut.result) meta.put(shut.result, SHUT);', wrong: '', finds: 'no-word-is-lost' },
    { model: 'pictures.tear.ts', file: FILES, right: 'new Blob([file.data], { type: file.type })', wrong: 'new Blob([file.data])', finds: 'media-type-preserved' },
    // Two go to read what waits, and each sends it.
    { model: 'pictures.tear.ts', file: FILES, right: 'if (sending) { asked = true; return; }', wrong: 'if (sending) asked = true;', finds: 'not-sent-again' },
    // One kept while another was on its way waits until something else happens.
    { model: 'pictures.tear.ts', file: FILES, right: 'if (asked) { asked = false; void sendWaiting(); }', wrong: 'asked = false;', finds: 'every-picture-is-sent' },
    // It is forgotten as soon as it has arrived, and its name comes back.
    { model: 'pictures.tear.ts', file: FILES, right: "await store('readwrite', (files) => files.put({ id, body, url, at: at ?? Date.now() } satisfies Waiting));", wrong: "await store('readwrite', (files) => files.delete(id));", finds: 'its-address-takes-its-place' },
    // Only what stands by itself gets its address, not what is inside another block.
    { model: 'pictures.tear.ts', file: FILES, right: '      visit(child);\n    }', wrong: '    }', finds: 'its-address-takes-its-place' },
    // One whose answer was lost is shown twice: as the server has it and as it waits.
    { model: 'guest-room.tear.ts', file: GUEST, right: '.filter(({ id }) => !this.theirs.some((remark) => remark.id === id))', wrong: '', finds: 'it-is-shown-once' },
    // Told to wait a minute, and what they wrote is thrown away.
    { model: 'guest-room.tear.ts', file: GUEST, right: '!(error instanceof Refused && error.status === 400)', wrong: '!(error instanceof Refused)', finds: 'nothing-said-is-lost' },
    // Taken back, and the copy that still waits comes into sight.
    { model: 'guest-room.tear.ts', file: GUEST, right: '    this.waiting.delete(id);\n    const isThere', wrong: '    const isThere', finds: 'what-is-taken-back-stays-away' },
    // It is taken back while it is on its way, and arrives all the same.
    { model: 'guest-room.tear.ts', file: GUEST, right: 'if (!this.waiting.has(id)) void this.run(() => this.away(id, false));', wrong: '', finds: 'what-is-taken-back-stays-away' },
    // It is changed while it is on its way, and stays as it was sent.
    { model: 'guest-room.tear.ts', file: GUEST, right: 'now && now.text !== said;', wrong: 'now && !said;', finds: 'what-it-was-changed-to-stands' },
    // What the owner wrote since is not put on the page.
    { model: 'guest-room.tear.ts', file: GUEST, right: 'if (JSON.stringify(seen.text) !== before) {', wrong: 'if (!before) {', finds: 'the-text-is-the-servers' },
    { model: 'outside.fuzz.ts', file: 'packages/theme/src/text.ts', right: 'return tag ? `<${tag}>` : \'\';', wrong: 'return part;', finds: 'contents-keep-only-words-and-emphasis' },
    { model: 'outside.fuzz.ts', file: 'packages/import/src/bring.ts', right: 'return url &&', wrong: 'return true || url &&', finds: 'lazy-images-use-web-addresses' },
    { model: 'outside.fuzz.ts', file: 'packages/text/src/footnotes.ts', right: 'if (inside || !notes.has(label))', wrong: 'if (!notes.has(label))', finds: 'code-keeps-footnote-marks' },
    // What no block can hold is thrown away with its words.
    { model: 'outside.fuzz.ts', file: TEXT, right: 'if (!said && !SHELL.test(html)) return [json];', wrong: 'if (!said && !SHELL.test(html)) return [];', finds: 'no-word-is-dropped' },
    // The editor's reader is given the text itself, and takes out of it what it does not know.
    { model: 'outside.fuzz.ts', file: LIBRARY, right: 'if (!knows(schema, given)) Y.applyUpdate', wrong: 'if (knows(schema, given)) Y.applyUpdate', finds: 'reading-changes-nothing' },
    // The text is turned where it stands in this browser, and the server has not said that it took it.
    { model: 'turn.tear.ts', file: TURN, right: 'return changeIn(copy, () => write(copy, next));', wrong: 'return changeIn(doc, () => write(doc, next));', finds: 'a-text-is-changed-only-by-the-server' },
    // Looked at is written down before the server took it, which it may not.
    { model: 'turn.tear.ts', file: TURN, right: 'if (update) await api.restate(body, rev, new Uint8Array(update));\n      else seen.revs[body] = rev;', wrong: 'seen.revs[body] = rev;\n      if (update) await api.restate(body, rev, new Uint8Array(update));', finds: 'all-that-can-be-blocks-is' },
    // What others wrote is put in the place of what was typed meanwhile.
    { model: 'source.tear.ts', file: SOURCE, right: ': both(base, mine, theirs);', wrong: ': theirs;', finds: 'no-word-is-lost' },
    // What is typed goes in without first hearing what came in the meantime.
    { model: 'source.tear.ts', file: SOURCE, right: 'hear(view);\n    const mine', wrong: 'const mine', finds: 'all-of-it-gets-there' },
    // What was heard is heard again, and put in once more.
    { model: 'source.tear.ts', file: SOURCE, right: '    base = theirs;\n', wrong: '', finds: 'no-word-stands-twice' },
    // An editor that is still open on what was there before writes it over what was put in its place.
    { model: 'desk.tear.ts', file: DESK, right: 'if (turnOf(id) !== turn) return;', wrong: 'void turn;', finds: 'what-was-put-in-its-place-stays' },
    // Closed just after the last letter, which is then never kept.
    { model: 'desk.tear.ts', file: DESK, right: 'return { last: () => { if (timer) run(); } };', wrong: 'return { last: () => undefined };', finds: 'what-was-written-is-there-again' },
    // One from an earlier version of the app stops the page from opening.
    { model: 'desk.tear.ts', file: DESK, right: 'try { fill((kept ?? plain).text); } catch { fill(plain.text); }', wrong: 'fill((kept ?? plain).text);', finds: 'it-opens' },
  ],
} satisfies Mistakes;
