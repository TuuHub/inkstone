// In a post: where you are, and notes under a finger.

export {};

const here = document.querySelector<HTMLElement>('.here');
if (here) {
  const links = [...here.querySelectorAll('a')];
  const headings = links.map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))));
  const wide = [...document.querySelectorAll('.prose > :is(.kg-width-wide, .kg-width-full)')];
  const list = here.firstElementChild!;
  let asked = 0;
  const look = () => {
    asked = 0;
    const line = innerHeight * .3;
    let now = headings.findLastIndex((heading) => heading && heading.getBoundingClientRect().top < line);
    // The last one may be too short to ever come up to the line.
    if (scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 4) now = links.length - 1;
    links.forEach((link, index) => { if (index === now) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current'); });
    const { top, bottom } = list.getBoundingClientRect();
    here.toggleAttribute('data-away', wide.some((one) => { const box = one.getBoundingClientRect(); return box.top < bottom + 16 && box.bottom > top - 16; }));
  };
  const ask = () => { asked ||= requestAnimationFrame(look); };
  addEventListener('scroll', ask, { passive: true });
  addEventListener('resize', ask);
  look();
}

const room = matchMedia(document.documentElement.dataset.kind === 'photos' ? 'not all' : '(min-width: 1180px)');
for (const ref of document.querySelectorAll<HTMLAnchorElement>('.ref a')) {
  ref.addEventListener('click', (event) => {
    const beside = ref.parentElement!.nextElementSibling;
    if (!beside?.matches('.beside')) return;
    event.preventDefault();
    if (room.matches) return;
    ref.setAttribute('aria-expanded', String(beside.classList.toggle('shown')));
  });
}
