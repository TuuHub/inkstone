/**
 * A search at the edge, as words.ts reads for it: every text that was never
 * read, in one transaction, and the clock stands still while it works. Were the
 * CPU that one event may use less than all of them take, the object would be
 * stopped, the transaction rolled back, and the next search would begin where
 * this one did.
 *
 * Bounds: three texts and one more, an event that has time for two, writing twice.
 * Not here: how long a text takes (measured: about 0.12 ms for 5 KB, so the
 * 30 s of an event are some 250 000 of them), the answer itself.
 *
 * `nothingIsEverRead` holds: that is the livelock.
 */
let unread = 3;
let writes = 0;
const TIME = 2;

export const search = () => {
  // Past its time, it is all undone.
  if (unread > TIME) return;
  unread = 0;
};
export const write = () => {
  if (writes >= 2 || unread >= 4) return;
  writes += 1;
  unread += 1;
};

export const nothingIsEverRead = () => unread >= 3;
