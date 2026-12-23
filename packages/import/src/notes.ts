// Notes at the foot of a page, back to the marks they are written with: `[^1]`
// where a number stands, and `[^1]: …` on a line of its own.

/**
 * Notes of whatever made the page: Pandoc, kramdown, GitHub, Hugo, Astro, Word.
 * Each has its own names, but in all of them the number leads to the note and
 * the note leads back to the number. Without the way back it is any other link.
 * `taken`: the names of notes there are where it goes.
 */
export function pairedNotes(root: ParentNode, make: Document, taken: Iterable<string> = []): void {
  const used = new Set(taken);
  const free = () => { let at = 1; while (used.has(String(at))) at += 1; return String(at); };
  const places = new Map([...root.querySelectorAll('[id], [name]')].map((element) => [element.id || element.getAttribute('name')!, element]));
  const to = (link: Element) => { const said = link.getAttribute('href')!.slice(1); try { return decodeURIComponent(said); } catch { return said; } };
  const links = [...root.querySelectorAll('a[href^="#"]')].filter((link) => to(link));
  const notes = new Map<Element, string>();
  for (const link of links) {
    const place = places.get(to(link));
    const note = place?.closest('li') ?? place?.closest('p, dd, div');
    if (!place || !note || note.contains(link)) continue;
    if (!notes.has(note)) {
      const from = [link, ...link.querySelectorAll('[id], [name]'), link.closest('sup')].flatMap((element) => [element?.id, element?.getAttribute('name')]).filter(Boolean);
      const back = [...note.querySelectorAll('a[href^="#"]')].filter((other) => from.includes(to(other)));
      const said = link.textContent.trim();
      // Two headings that lead to one another have more to say than a number.
      if (!back.length || said.length > 5) continue;
      const label = (to(link).match(/^(?:user-content-)?fn[:-]?(.+)$/u)?.[1] ?? said).replace(/[\s[\]()^]+/gu, '') || free();
      notes.set(note, used.has(label) ? free() : label);
      used.add(notes.get(note)!);
    }
    (link.closest('sup') ?? link).replaceWith(make.createTextNode(`[^${notes.get(note)}]`));
  }
  for (const [note, label] of notes) {
    note.querySelectorAll('a[href^="#"]').forEach((back) => { if (places.get(to(back)) && !note.contains(places.get(to(back))!)) (back.closest('sup') ?? back).remove(); });
    const line = make.createElement('p');
    line.append(`[^${label}]: `);
    const paragraphs = [...note.querySelectorAll('p')].filter((paragraph) => paragraph.textContent.trim() || paragraph.childElementCount);
    (paragraphs.length ? paragraphs : [note]).forEach((source, index) => {
      if (index) line.append(make.createElement('br'));
      line.append(...source.childNodes);
    });
    // The way back often stood behind a space.
    line.normalize();
    if (line.lastChild?.nodeType === 3) line.lastChild.textContent = line.lastChild.textContent!.trimEnd();
    const list = note.matches('li') ? note.parentElement : null;
    const box = list?.closest('.footnotes, [data-footnotes], [role="doc-endnotes"]');
    if (box?.previousElementSibling?.matches('hr')) box.previousElementSibling.remove();
    (box ?? list ?? note).before(line);
    note.remove();
    if (list && !list.children.length) {
      // What is left of the box is a line, or a title for those who hear the page.
      box?.querySelectorAll('hr, .sr-only').forEach((element) => element.remove());
      list.remove();
    }
  }
}

/** The same of markdown-it, which says so in its classes. */
export function restoreFootnotes(root: ParentNode, make: Document): void {
  for (const reference of root.querySelectorAll('sup.footnote-ref')) {
    const target = reference.querySelector('a')?.getAttribute('href')?.match(/^#fn(.+)$/u)?.[1]?.replace(/:\d+$/u, '');
    if (target) reference.replaceWith(make.createTextNode(`[^${decodeURIComponent(target)}]`));
  }
  for (const section of root.querySelectorAll('section.footnotes')) {
    const notes = [...section.querySelectorAll('li')].map((item) => {
      item.querySelectorAll('.footnote-backref').forEach((back) => back.remove());
      const line = make.createElement('p');
      line.append(`[^${item.id.replace(/^fn/u, '')}]: `);
      const paragraphs = item.querySelectorAll('p');
      (paragraphs.length ? [...paragraphs] : [item]).forEach((source, index) => {
        if (index) line.append(make.createElement('br'));
        line.append(...source.childNodes);
      });
      return line;
    });
    if (section.previousElementSibling?.matches('hr.footnotes-sep')) section.previousElementSibling.remove();
    section.replaceWith(...notes);
  }
}
