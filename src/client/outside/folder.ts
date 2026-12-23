// A folder that was dropped, as the files in it, each with its path as a
// browser gives it for a folder that was chosen.

/** Nobody wrote what is in these. */
export const ASIDE = /(?:^|\/)(?:node_modules\/|__MACOSX\/|\.)/u;

const inside = async (folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> => {
  const reader = folder.createReader();
  const all: FileSystemEntry[] = [];
  // It gives them out a hundred at a time, and nothing when that was all.
  for (;;) {
    const some = await new Promise<FileSystemEntry[]>((resolve, reject) => { reader.readEntries(resolve, reject); });
    if (!some.length) return all;
    all.push(...some);
  }
};

async function filesOf(entry: FileSystemEntry): Promise<File[]> {
  const path = entry.fullPath.slice(1);
  if (ASIDE.test(`${path}/`)) return [];
  if (entry.isDirectory) return (await Promise.all((await inside(entry as FileSystemDirectoryEntry)).map(filesOf))).flat();
  const file = await new Promise<File>((resolve, reject) => { (entry as FileSystemFileEntry).file(resolve, reject); });
  return [Object.defineProperty(file, 'webkitRelativePath', { value: path.includes('/') ? path : '' })];
}

/** To be asked while the drop is still going on: what was dropped is gone right after. */
export function dropped({ items, files }: DataTransfer): Promise<File[]> {
  const all = [...files];
  const entries = [...items].map((item) => item.webkitGetAsEntry()).filter((entry) => entry !== null);
  return entries.some((entry) => entry.isDirectory) ? Promise.all(entries.map(filesOf)).then((some) => some.flat()) : Promise.resolve(all);
}

/** A file let go beside the place for it would be opened by the browser, in the place of the app. */
export function catchStray(target: Pick<EventTarget, 'addEventListener'>): void {
  for (const kind of ['dragover', 'drop']) target.addEventListener(kind, (event) => {
    const { dataTransfer } = event as DragEvent;
    if (event.defaultPrevented || !dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    dataTransfer.dropEffect = 'none';
  });
}
