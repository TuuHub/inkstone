import type { Mistakes } from '../models.ts';

const DISK = 'src/client/sync/disk.ts';
const FILES = 'src/client/sync/files.ts';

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
    // Two go to read what waits, and each sends it.
    { model: 'pictures.tear.ts', file: FILES, right: 'if (sending) { asked = true; return; }', wrong: 'if (sending) asked = true;', finds: 'not-sent-again' },
    // One kept while another was on its way waits until something else happens.
    { model: 'pictures.tear.ts', file: FILES, right: 'if (asked) { asked = false; void sendWaiting(); }', wrong: 'asked = false;', finds: 'every-picture-is-sent' },
    // It is forgotten as soon as it has arrived, and its name comes back.
    { model: 'pictures.tear.ts', file: FILES, right: "await store('readwrite', (files) => files.put({ id, body, url, at: at ?? Date.now() } satisfies Waiting));", wrong: "await store('readwrite', (files) => files.delete(id));", finds: 'its-address-takes-its-place' },
    // Only what stands by itself gets its address, not what is inside another block.
    { model: 'pictures.tear.ts', file: FILES, right: '      visit(child);\n    }', wrong: '    }', finds: 'its-address-takes-its-place' },
  ],
} satisfies Mistakes;
