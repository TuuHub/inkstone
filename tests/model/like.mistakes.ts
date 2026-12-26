import type { Mistakes } from '../models.ts';

const STORE = 'packages/core/src/server/store.ts';

export default {
  mistakes: [
    // The `;` is taken for the letter before `:`, and no other language is found.
    { model: 'like.fst', file: 'tests/model/like.fst', right: 'let semicolon : byte = 59', wrong: 'let semicolon : byte = 57', finds: 'between' },
    // Everything that begins with the id, also the id of another post.
    { model: 'like.fst', file: 'tests/model/like.fst', right: 'body = id || (before (id @ [colon]) body &&', wrong: 'body = id || (before id body &&', finds: 'range_TakesExactlyTheTextsOfThePost' },

    { model: 'wipe.tear.ts', file: STORE, right: `"(body = ?1 OR (body > ?1 || ':' AND body < ?1 || ';'))"`, wrong: `"(body = ?1 OR body LIKE ?1 || ':%')"`, finds: 'a-text-goes-only-with-its-post' },

    // It has time for all of them.
    { model: 'search-now.tla.ts', file: 'tests/model/search-now.tla.ts', right: 'const TIME = 2;', wrong: 'const TIME = 4;', finds: 'nothingIsEverRead' },
    // What an alarm read is not kept.
    { model: 'search-batched.tla.ts', file: 'tests/model/search-batched.tla.ts', right: '  unread -= unread < TIME ? unread : TIME;\n', wrong: '  if (unread <= TIME) unread = 0;\n', finds: 'allAreRead' },
  ],
} satisfies Mistakes;
