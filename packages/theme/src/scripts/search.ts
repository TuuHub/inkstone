interface Entry { href: string; title: string; lang: string; date: string; tags: string[]; text: string }

let entries: Promise<Entry[]> | undefined;
const MOST = 20;
const fold = (text: string) => text.normalize('NFKC').toLocaleLowerCase();

function marked(text: string, words: string[]): Node[] {
  const low = fold(text);
  // Folding can change how long a text is, and then nothing is marked.
  const spots = low.length === text.length ? words.flatMap((word) => { const from = low.indexOf(word); return from < 0 ? [] : [[from, from + word.length] as const]; }).sort(([a], [b]) => a - b) : [];
  const nodes: Node[] = [];
  let at = 0;
  for (const [from, to] of spots) {
    if (from < at) continue;
    const mark = document.createElement('mark');
    mark.textContent = text.slice(from, to);
    nodes.push(document.createTextNode(text.slice(at, from)), mark);
    at = to;
  }
  return [...nodes, document.createTextNode(text.slice(at))];
}

function find(list: Entry[], asked: string): { entry: Entry; near: string }[] {
  const words = fold(asked).split(/\s+/u).filter(Boolean);
  if (!words.length) return list.slice(0, 8).map((entry) => ({ entry, near: '' }));
  return list.flatMap((entry) => {
    const [title, tags, text] = [fold(entry.title), fold(entry.tags.join(' ')), fold(entry.text)];
    let weight = 0;
    for (const word of words) {
      const worth = title.includes(word) ? 4 : tags.includes(word) ? 2 : text.includes(word) ? 1 : 0;
      if (!worth) return [];
      weight += worth;
    }
    const first = text.indexOf(words.find((word) => text.includes(word)) ?? '\n');
    const from = Math.max(0, first - 14);
    return [{ entry, weight, near: first < 0 || text.length !== entry.text.length ? '' : `${from ? '…' : ''}${entry.text.slice(from, from + 120)}` }];
  }).sort((a, b) => b.weight - a.weight).slice(0, MOST);
}

let bound = false;
export async function open(dialog: HTMLDialogElement): Promise<void> {
  const input = dialog.querySelector('input')!;
  const list = dialog.querySelector('ol')!;
  const none = dialog.querySelector<HTMLElement>('.none')!;
  let now = 0;
  const rows = () => [...list.children] as HTMLElement[];
  const choose = (index: number) => {
    now = Math.max(0, Math.min(rows().length - 1, index));
    rows().forEach((row, place) => row.setAttribute('aria-selected', String(place === now)));
    const row = rows()[now];
    if (row) { input.setAttribute('aria-activedescendant', row.id); row.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  };
  const draw = async () => {
    entries ??= fetch(dialog.dataset.from!).then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.json() as Promise<Entry[]>; });
    let all: Entry[];
    try { all = await entries; } catch { entries = undefined; return; }
    const asked = input.value;
    const words = fold(asked).split(/\s+/u).filter(Boolean);
    const day = new Intl.DateTimeFormat(document.documentElement.lang, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
    list.replaceChildren(...find(all, asked).map(({ entry, near }, index) => {
      const row = document.createElement('li');
      Object.assign(row, { id: `found-${index}`, role: 'option' });
      const link = Object.assign(document.createElement('a'), { href: entry.href, tabIndex: -1 });
      const title = document.createElement('span');
      title.lang = entry.lang;
      title.append(...marked(entry.title, words));
      const time = Object.assign(document.createElement('time'), { dateTime: entry.date, textContent: day.format(new Date(entry.date)) });
      link.append(title, time);
      if (near) { const small = document.createElement('small'); small.lang = entry.lang; small.append(...marked(near, words)); link.append(small); }
      row.append(link);
      row.addEventListener('pointermove', () => { if (row.getAttribute('aria-selected') !== 'true') choose(index); });
      return row;
    }));
    none.textContent = list.children.length ? '' : none.dataset.none!;
    choose(0);
  };
  if (!bound) {
    bound = true;
    input.addEventListener('input', () => void draw());
    input.addEventListener('keydown', (event) => {
      if (event.isComposing) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); choose(now + (event.key === 'ArrowDown' ? 1 : -1)); }
      if (event.key === 'Enter') { event.preventDefault(); rows()[now]?.querySelector('a')?.click(); }
      // A search field would only empty itself first.
      if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
    });
    dialog.querySelector('[data-close]')!.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => { input.value = ''; });
    // Gone back to, the page is there again without it.
    addEventListener('pagehide', () => dialog.close());
  }
  dialog.showModal();
  input.focus();
  await draw();
}
