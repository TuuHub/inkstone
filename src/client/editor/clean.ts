import DOMPurify from 'dompurify';

const FRAME_HOSTS = /^(?:www\.youtube(?:-nocookie)?\.com|youtube\.com|player\.vimeo\.com|player\.bilibili\.com|embed\.music\.apple\.com|open\.spotify\.com)$/u;

const FRAME = 'allow-scripts allow-same-origin allow-popups allow-presentation';
/** Somebody's own page, and not one of the app's, which would share its session. */
export const isElsewhere = (address: string | null): boolean => {
  const url = URL.parse(address ?? '');
  return url?.protocol === 'https:' && url.origin !== window.location.origin;
};

/** Markup from elsewhere, safe to show on the page that holds the writer's session. `drawn`: with blocks in it that were drawn here. */
export function cleanHtml(html: string, drawn = false): string {
  const fragment = DOMPurify.sanitize(html, {
    ADD_TAGS: ['iframe'],
    ADD_ATTR: ['allow', 'allowfullscreen', 'frameborder', 'loading', 'playsinline'],
    FORBID_TAGS: ['form', 'style', 'base', 'link', 'meta'],
    RETURN_DOM_FRAGMENT: true,
  }) as DocumentFragment | null;
  if (!fragment) return '';
  for (const frame of fragment.querySelectorAll('iframe')) {
    const src = frame.getAttribute('src');
    if (isElsewhere(src) && (drawn || FRAME_HOSTS.test(URL.parse(src!)!.hostname))) frame.setAttribute('sandbox', FRAME);
    else frame.remove();
  }
  // Image hosts turn away pages they do not know by their address.
  for (const media of fragment.querySelectorAll('img')) media.setAttribute('referrerpolicy', 'no-referrer');
  const box = document.createElement('div');
  box.append(fragment);
  return box.innerHTML;
}
