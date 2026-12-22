import DOMPurify from 'dompurify';

const FRAME_HOSTS = /^(?:www\.youtube(?:-nocookie)?\.com|youtube\.com|player\.vimeo\.com|player\.bilibili\.com|embed\.music\.apple\.com|open\.spotify\.com)$/u;

/** Markup from elsewhere, safe to show on the page that holds the writer's session. */
export function cleanHtml(html: string): string {
  const fragment = DOMPurify.sanitize(html, {
    ADD_TAGS: ['iframe'],
    ADD_ATTR: ['allow', 'allowfullscreen', 'frameborder', 'loading', 'playsinline'],
    FORBID_TAGS: ['form', 'style', 'base', 'link', 'meta'],
    RETURN_DOM_FRAGMENT: true,
  }) as DocumentFragment | null;
  if (!fragment) return '';
  for (const frame of fragment.querySelectorAll('iframe')) {
    const url = URL.parse(frame.getAttribute('src') ?? '');
    if (url?.protocol === 'https:' && FRAME_HOSTS.test(url.hostname)) frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-presentation');
    else frame.remove();
  }
  // Image hosts turn away pages they do not know by their address.
  for (const media of fragment.querySelectorAll('img')) media.setAttribute('referrerpolicy', 'no-referrer');
  const box = document.createElement('div');
  box.append(fragment);
  return box.innerHTML;
}
