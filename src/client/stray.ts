/** A file let go beside the place for it would be opened by the browser, in the place of the app. */
export function catchStray(target: Pick<EventTarget, 'addEventListener'>): void {
  for (const kind of ['dragover', 'drop']) target.addEventListener(kind, (event) => {
    const { dataTransfer } = event as DragEvent;
    if (event.defaultPrevented || !dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    dataTransfer.dropEffect = 'none';
  });
}
