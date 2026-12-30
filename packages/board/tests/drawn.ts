// What draws a board, as on a machine without a page. Run with all the others, one of them may have left a
// window here that is only half of one, and the libraries look for what a whole one has.

/** Takes the page away, and gives back what puts it there again. */
function away(): () => void {
  const { window, document } = globalThis;
  for (const name of ['window', 'document']) Reflect.deleteProperty(globalThis, name);
  return () => { if (window) Object.assign(globalThis, { window }); if (document) Object.assign(globalThis, { document }); };
}

const back = away();
await import('../../core/src/shared/board.ts');
const parts = await import('../src/parts.ts');
export const { UI } = await import('../src/kinds/ui.tsx');
back();

export const partHtml: typeof parts.partHtml = (...said) => {
  const restore = away();
  try { return parts.partHtml(...said); } finally { restore(); }
};
