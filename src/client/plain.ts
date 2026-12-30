// A browser holds a few things back from an address without https, such as the
// one a server at home has on its own network. What the app cannot do without
// is made up for here, before anything else is loaded.

export function madeId(): ReturnType<Crypto['randomUUID']> {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
if (!('randomUUID' in crypto)) Object.defineProperty(Crypto.prototype, 'randomUUID', { configurable: true, value: madeId });

/** The way it was done before there was a clipboard to ask. */
function copyOut(text: string): Promise<void> {
  const last = document.activeElement;
  const chosen = getSelection()?.rangeCount ? getSelection()!.getRangeAt(0) : null;
  const area = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  area.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0';
  // What is open keeps the focus inside itself, so it goes in there.
  (last?.closest('dialog, [role=dialog], [popover]') ?? document.body).append(area);
  area.select();
  const went = document.execCommand('copy');
  area.remove();
  if (last instanceof HTMLElement) last.focus({ preventScroll: true });
  if (chosen) { getSelection()!.removeAllRanges(); getSelection()!.addRange(chosen); }
  return went ? Promise.resolve() : Promise.reject(new Error('copy'));
}
if (typeof document !== 'undefined' && !('clipboard' in navigator)) Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copyOut } });
