// A drawing, taken hold of. What is saved is an ordinary SVG, which any site shows,
// and it carries the board it was made from, so that it opens again as it was left.

import '@excalidraw/excalidraw/index.css';
import './board.css';

import { convertToExcalidrawElements, Excalidraw, exportToSvg, FONT_FAMILY, loadFromBlob, MainMenu } from '@excalidraw/excalidraw';
import type { AppState, BinaryFileData, BinaryFiles, ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from '@excalidraw/excalidraw/types';
import * as React from 'react';

import { listed, t, tongue } from '#core/shared/words.ts';
import { router } from '../route.ts';
import { plain, wholeOf } from '../sync/files.ts';
import { isDark, onDark } from '../theme.ts';
import { Button, say, sure } from '../ui/ui.tsx';
import type { Drawing } from './open.tsx';
import { readSvg, type Skeleton } from './read.ts';

declare const __BOARD_ASSETS__: string;
declare global { interface Window { EXCALIDRAW_ASSET_PATH?: string } }
// Letters come from here and from nowhere else (vite.config.ts).
window.EXCALIDRAW_ASSET_PATH = __BOARD_ASSETS__;

type Elements = ReturnType<ExcalidrawImperativeAPI['getSceneElements']>;

const LANG = { en: 'en', zh: 'zh-CN', ja: 'ja-JP' }[tongue];
/** How a new thing is drawn: clean lines, not a sketch by hand. */
const PLAIN = {
  currentItemRoughness: 0,
  currentItemFillStyle: 'solid',
  currentItemStrokeWidth: 1,
  currentItemFontFamily: FONT_FAMILY.Helvetica,
  viewBackgroundColor: '#ffffff',
} satisfies Partial<AppState>;
const SCENE = '<!-- payload-type:application/vnd.excalidraw+json -->';
/** What the tools above and below cover of the canvas. */
const CLEAR = { top: 64, bottom: 48, left: 0, right: 0 };
/** Room around what is drawn. */
const EDGE_PX = 16;

/** The same for what was read out of a picture, where that does not say otherwise. */
function plainly(element: Skeleton): Skeleton {
  const drawn = { roughness: 0, fillStyle: 'solid', strokeWidth: 1, fontFamily: FONT_FAMILY.Helvetica, ...element } as Skeleton & { label?: object };
  // A label is made by itself, and takes none of this from what it is on. What is added later goes by the last thing there.
  return (drawn.label ? { ...drawn, label: { fontFamily: FONT_FAMILY.Helvetica, roughness: 0, ...drawn.label } } : drawn) as Skeleton;
}

/** What reading a drawing may leave out, said in the writer's language. */
const LOST: Record<string, () => string> = {
  animation: () => t('animation'),
  bold: () => t('bold'),
  clip: () => t('clipping'),
  drawing: () => t('the whole drawing'),
  filter: () => t('filter'),
  gradient: () => t('gradient'),
  html: () => t('embedded page'),
  image: () => t('image'),
  italic: () => t('italic'),
  link: () => t('link'),
  mask: () => t('mask'),
  pattern: () => t('pattern'),
  script: () => t('script'),
  size: () => t('parts past the limit'),
  'text-path': () => t('text along a line'),
};

interface Opened { initial: ExcalidrawInitialDataState; lost: string[] }

/**
 * A board may come from anybody. What shows a page is left out of it, and a picture on it is one it
 * brings along, so that opening it asks nobody else for anything.
 */
function harmless(elements: NonNullable<ExcalidrawInitialDataState['elements']>, files: BinaryFiles) {
  return {
    elements: elements.filter(({ type }) => type !== 'iframe' && type !== 'embeddable').map((element) => (element.customData ? { ...element, customData: undefined } : element)),
    files: Object.fromEntries(Object.entries(files).filter(([, { dataURL }]) => dataURL.startsWith('data:image/'))),
  };
}

async function open(src: string | null): Promise<Opened> {
  const start = (elements: ExcalidrawInitialDataState['elements'], files: BinaryFiles, lost: string[]): Opened => (
    { initial: { elements, files, appState: PLAIN, scrollToContent: true }, lost });
  if (!src) return start([], {}, []);
  const text = await (await wholeOf(src)).text();
  if (text.includes(SCENE)) {
    const scene = await loadFromBlob(new Blob([text], { type: 'image/svg+xml' }), null, null);
    const safe = harmless(scene.elements, scene.files);
    return start(safe.elements, safe.files, []);
  }
  const { elements, files, lost } = readSvg(text);
  return start(convertToExcalidrawElements(elements.map(plainly), { regenerateIds: false }), files as unknown as BinaryFiles, lost);
}

/** A photo put on a board says where it was taken no more than one put into a text. */
async function withoutPlaces(file: BinaryFileData): Promise<BinaryFileData> {
  const [, type, data] = /^data:(image\/(?:jpeg|png|webp));base64,(.*)$/su.exec(file.dataURL) ?? [];
  if (!type) return file;
  const blob = new Blob([Uint8Array.from(atob(data!), (letter) => letter.charCodeAt(0))], { type });
  const bare = await plain(blob);
  if (bare === blob) return file;
  const reader = new FileReader();
  await new Promise((done, failed) => { reader.onload = done; reader.onerror = failed; reader.readAsDataURL(bare); });
  return { ...file, dataURL: reader.result as BinaryFileData['dataURL'] };
}

async function picture(elements: Elements, appState: AppState, all: BinaryFiles): Promise<{ blob: Blob; w: number; h: number }> {
  const files: BinaryFiles = {};
  for (const element of elements) {
    const file = element.type === 'image' && element.fileId ? all[element.fileId] : undefined;
    if (file) files[file.id] = await withoutPlaces(file);
  }
  const svg = await exportToSvg({
    elements, files, exportPadding: EDGE_PX,
    appState: { ...appState, exportBackground: true, viewBackgroundColor: '#ffffff', exportWithDarkMode: false, exportEmbedScene: true, exportScale: 1 },
  });
  const text = new XMLSerializer().serializeToString(svg);
  // Without the board in it, it could never be taken apart again. It only says so to the console.
  if (!text.includes(SCENE)) throw new Error('scene');
  const side = (name: string) => Math.ceil(Number(svg.getAttribute(name)));
  return { blob: new Blob([text], { type: 'image/svg+xml' }), w: side('width'), h: side('height') };
}

/** Another word whenever what is on the board is another. */
const signed = (elements: Elements) => elements.filter(({ isDeleted }) => !isDeleted).map(({ id, versionNonce }) => `${id}:${versionNonce}`).join();

const discard = () => sure(t('Discard what you changed on the board?'), t('Discard'), undefined, t('Keep drawing'));

export default function Board({ drawing, onClose }: { drawing: Drawing; onClose: () => void }) {
  const [opened, setOpened] = React.useState<Opened | null>(null);
  const [bad, setBad] = React.useState<string | null>(null);
  /** Whether it is another board than it was opened as, and whether there is anything on it. */
  const [state, setState] = React.useState({ changed: false, empty: true });
  const [busy, setBusy] = React.useState(false);
  const dark = React.useSyncExternalStore(onDark, isDark);
  const api = React.useRef<ExcalidrawImperativeAPI | null>(null);
  const first = React.useRef<string | null>(null);
  const changed = React.useRef(false);
  const saving = React.useRef(false);

  React.useEffect(() => {
    open(drawing.src).then(setOpened, (error: unknown) => {
      console.warn('board', error);
      setBad(t('Cannot open the board'));
    });
  }, [drawing]);

  const leave = async () => {
    if (saving.current) return;
    if (!changed.current || await discard()) onClose();
  };

  // Back in the browser, or another page asked for by something else: it asks first as well.
  React.useEffect(() => router.history.block({
    enableBeforeUnload: () => changed.current,
    blockerFn: async ({ currentLocation, nextLocation }) => {
      if (currentLocation.pathname === nextLocation.pathname) return false;
      if (saving.current || (changed.current && !await discard())) return true;
      onClose();
      return false;
    },
  }), [onClose]);

  const save = async () => {
    const board = api.current;
    if (!board || saving.current || !changed.current) return;
    const elements = board.getSceneElements();
    if (!elements.length) return;
    saving.current = true;
    setBusy(true);
    try {
      const made = await picture(elements, board.getAppState(), board.getFiles());
      await drawing.save(made.blob, made.w, made.h);
      changed.current = false;
      onClose();
    } catch (error) {
      console.warn('board', error);
      say(error instanceof Error && error.name === 'Said' ? error.message : t('Cannot save the board'), { bad: true });
      setBusy(false);
    } finally {
      saving.current = false;
    }
  };

  const onChange = (elements: Elements) => {
    const now = signed(elements);
    if (first.current === null) {
      first.current = now;
      // Once it has been measured.
      if (now) requestAnimationFrame(() => api.current?.scrollToContent(undefined, { fitToContent: true, canvasOffsets: CLEAR }));
    }
    changed.current = now !== first.current;
    const empty = !elements.some(({ isDeleted }) => !isDeleted);
    setState((before) => (before.changed === changed.current && before.empty === empty ? before : { changed: changed.current, empty }));
  };

  return (
    <div
      className="board-in"
      onKeyDownCapture={(event) => {
        if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's') return;
        event.preventDefault();
        event.stopPropagation();
        void save();
      }}
    >
      <header className="board-head">
        <h2>{t('Board')}</h2>
        <p className="board-note" role="status">{opened?.lost.length ? t('Left out: {what}. The original stays in the history', { what: listed(opened.lost.map((kind) => LOST[kind]?.() ?? kind)) }) : ''}</p>
        <Button kind="plain" className="board-close" onClick={() => void leave()}>{t('Close')}</Button>
        <Button kind="main" disabled={!state.changed || state.empty || busy} aria-busy={busy || undefined} onClick={() => void save()}>{t('Save')}</Button>
      </header>
      {bad ? <div className="board-instead"><p role="alert">{bad}</p></div> : !opened ? <div className="board-instead"><span className="spinner" role="status" aria-label={t('Reading')} /></div> : (
        // What is drawn while it is being saved would not be in it.
        <div className="board-canvas" inert={busy}>
          <Excalidraw
            excalidrawAPI={(made) => { api.current = made; }}
            initialData={opened.initial}
            onChange={onChange}
            langCode={LANG}
            theme={dark ? 'dark' : 'light'}
            autoFocus
            aiEnabled={false}
            // Helvetica, which is the one here, is among them.
            showDeprecatedFonts
            // A frame with another site in it would be a blank in the picture.
            validateEmbeddable={false}
            UIOptions={{ canvasActions: { changeViewBackgroundColor: false, export: false, loadScene: false, saveToActiveFile: false, toggleTheme: false } }}
          >
            <MainMenu>
              <MainMenu.DefaultItems.SaveAsImage />
              <MainMenu.DefaultItems.ClearCanvas />
              <MainMenu.DefaultItems.Help />
            </MainMenu>
          </Excalidraw>
        </div>
      )}
    </div>
  );
}
