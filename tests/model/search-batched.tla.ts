/**
 * The other way, which Inkstone does not take: each alarm reads what there is
 * time for and keeps it. All are read in the end, whatever is written
 * meanwhile, as long as writing comes to an end.
 *
 * Bounds: four texts, an event that has time for two, writing twice.
 * Not here: the product has no such alarm, and what a search answers meanwhile.
 */
let unread = 4;
let writes = 0;
const TIME = 2;

/** @fair */
export const alarm = () => {
  if (unread === 0) return;
  unread -= unread < TIME ? unread : TIME;
};
export const write = () => {
  if (writes >= 2 || unread >= 4) return;
  writes += 1;
  unread += 1;
};

/** @eventually */
export const allAreRead = () => unread === 0;
export const neverLessThanNone = () => unread >= 0;
