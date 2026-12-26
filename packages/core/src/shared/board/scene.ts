// The scene that Excalidraw puts inside the SVG it exports. The picture is what
// everybody sees; the scene is what can be changed again.

export interface Element {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
  strokeColor?: string;
  backgroundColor?: string;
  fillStyle?: string;
  strokeWidth?: number;
  strokeStyle?: string;
  opacity?: number;
  roundness?: { type: number; value?: number } | null;
  roughness?: number;
  groupIds?: string[];
  frameId?: string | null;
  index?: string | null;
  isDeleted?: boolean;
  boundElements?: { id: string; type: string }[] | null;
  version?: number;
  versionNonce?: number;
  updated?: number;
  seed?: number;
  // Text.
  text?: string;
  originalText?: string;
  fontSize?: number;
  fontFamily?: number;
  lineHeight?: number;
  textAlign?: string;
  verticalAlign?: string;
  containerId?: string | null;
  autoResize?: boolean;
  // Lines, arrows and what was drawn by hand.
  points?: [number, number][];
  pressures?: number[];
  simulatePressure?: boolean;
  startBinding?: Binding | null;
  endBinding?: Binding | null;
  startArrowhead?: string | null;
  endArrowhead?: string | null;
  elbowed?: boolean;
  // Images and frames.
  fileId?: string | null;
  scale?: [number, number];
  crop?: { x: number; y: number; width: number; height: number; naturalWidth: number; naturalHeight: number } | null;
  name?: string | null;
  [more: string]: unknown;
}
export interface Binding { elementId: string; focus: number; gap: number; fixedPoint?: [number, number] }
export interface SceneFile { id: string; mimeType: string; dataURL: string; [more: string]: unknown }
export interface Scene {
  elements: Element[];
  files: Record<string, SceneFile>;
  appState: Record<string, unknown>;
  source?: string;
}

/** An SVG says it holds a scene, and it cannot be had from it. */
export class BadScene extends Error {}

/** In characters of the SVG, bytes of the JSON when unpacked, and what a scene may hold. */
export const LIMITS = { svg: 24 << 20, json: 32 << 20, elements: 10_000, points: 200_000, far: 1e7 };

const TYPE = 'application/vnd.excalidraw+json';
const START = '<!-- payload-start -->';
const END = '<!-- payload-end -->';
/** What an export keeps of how the board was set. */
const KEPT = ['gridSize', 'gridStep', 'gridModeEnabled', 'viewBackgroundColor'];

const bytesOf = (binary: string): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};
/** One character for each byte. */
const binaryOf = (bytes: Uint8Array): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return out;
};

/** Packs or unpacks, and stops as soon as more than `most` bytes come out. */
async function through(bytes: Uint8Array<ArrayBuffer>, by: CompressionStream | DecompressionStream, most: number): Promise<Uint8Array> {
  const reader = new Blob([bytes]).stream().pipeThrough(by).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) {
      await reader.cancel();
      throw new BadScene('The scene in this picture is too large.');
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const near = (value: unknown) => typeof value === 'number' && Math.abs(value) <= LIMITS.far;
const absent = (value: unknown) => value === undefined || value === null;
const word = (value: unknown) => absent(value) || typeof value === 'string';

/** What the other modules rely on. Whatever else an element says stays as it is. */
function checked(said: unknown): Scene {
  const not = (): never => { throw new BadScene('The scene in this picture is broken.'); };
  if (!record(said) || said.type !== 'excalidraw' || !Array.isArray(said.elements) || said.elements.length > LIMITS.elements) return not();
  const ids = new Set<string>();
  let points = 0;
  for (const e of said.elements as unknown[]) {
    if (!record(e) || typeof e.id !== 'string' || typeof e.type !== 'string' || ids.has(e.id)) return not();
    ids.add(e.id);
    if (![e.x, e.y, e.width, e.height].every(near) || (e.angle !== undefined && !near(e.angle))) return not();
    if (![e.name, e.originalText, e.containerId, e.frameId, e.startArrowhead, e.endArrowhead].every(word)) return not();
    if (![e.startBinding, e.endBinding].every((b) => absent(b) || (record(b) && typeof b.elementId === 'string'))) return not();
    if (!absent(e.scale) && !Array.isArray(e.scale)) return not();
    if (!absent(e.crop) && !(record(e.crop) && ['x', 'y', 'width', 'height', 'naturalWidth', 'naturalHeight'].every((key) => near((e.crop as Record<string, unknown>)[key])))) return not();
    for (const key of ['strokeWidth', 'opacity', 'fontSize', 'fontFamily', 'lineHeight']) if (e[key] !== undefined && !near(e[key])) return not();
    if (e.type === 'text' && typeof e.text !== 'string') return not();
    if (e.type === 'arrow' || e.type === 'line' || e.type === 'freedraw') {
      if (!Array.isArray(e.points) || !e.points.every((p) => Array.isArray(p) && near(p[0]) && near(p[1]))) return not();
      points += e.points.length;
      if (points > LIMITS.points) return not();
    }
    if (e.groupIds !== undefined && !Array.isArray(e.groupIds)) return not();
    if (e.boundElements && (!Array.isArray(e.boundElements) || !e.boundElements.every((b) => record(b) && typeof b.id === 'string'))) return not();
  }
  const files = record(said.files) ? said.files : {};
  if (!Object.values(files).every((f) => record(f) && typeof f.dataURL === 'string' && f.dataURL.startsWith('data:image/'))) return not();
  return {
    elements: said.elements as Element[],
    files: files as Record<string, SceneFile>,
    appState: record(said.appState) ? said.appState : {},
    ...(typeof said.source === 'string' ? { source: said.source } : {}),
  };
}

/** Where the payload stands, if there is one. */
function payloadIn(svg: string): { from: number; to: number } | null {
  // With the start of the comment, which words in a drawing cannot hold unescaped.
  if (!svg.includes(`<!-- payload-type:${TYPE}`)) return null;
  const start = svg.indexOf(START);
  const to = start < 0 ? -1 : svg.indexOf(END, start);
  if (to < 0) throw new BadScene('The scene in this picture is cut off.');
  return { from: start + START.length, to };
}

/** The scene inside, or null for a picture that has none. Throws `BadScene` for one that cannot be read. */
export async function readScene(svg: string): Promise<Scene | null> {
  if (svg.length > LIMITS.svg) throw new BadScene('This picture is too large to be a board.');
  const at = payloadIn(svg);
  if (!at) return null;
  try {
    // Version 1 wrote the text as UTF-8, and later ones a byte for each character.
    const old = (/<!-- payload-version:(\d+) -->/.exec(svg)?.[1] ?? '1') === '1';
    const binary = atob(svg.slice(at.from, at.to).trim());
    const utf8 = new TextDecoder('utf-8', { fatal: true });
    const outer: unknown = JSON.parse(old ? utf8.decode(bytesOf(binary)) : binary);
    if (!record(outer)) throw new BadScene('The scene in this picture is broken.');
    if (!('encoded' in outer)) return checked(outer);
    if (outer.encoding !== 'bstring' || typeof outer.encoded !== 'string') throw new BadScene('The scene in this picture is packed in an unknown way.');
    let bytes: Uint8Array = bytesOf(outer.encoded);
    if (outer.compressed) bytes = await through(bytes as Uint8Array<ArrayBuffer>, new DecompressionStream('deflate'), LIMITS.json);
    if (bytes.length > LIMITS.json) throw new BadScene('The scene in this picture is too large.');
    return checked(JSON.parse(utf8.decode(bytes)));
  } catch (error) {
    if (error instanceof BadScene) throw error;
    throw new BadScene('The scene in this picture is broken.', { cause: error });
  }
}

/** The `<metadata>` element that holds a scene, as Excalidraw writes it. */
export async function metadataOf(scene: Scene): Promise<string> {
  const elements = scene.elements.filter((e) => !e.isDeleted).map((e) => (e.type === 'line' || e.type === 'arrow' ? { ...e, lastCommittedPoint: null } : e));
  const used = new Set(elements.map((e) => e.fileId));
  const json = JSON.stringify({
    type: 'excalidraw',
    version: 2,
    source: scene.source ?? 'inkstone',
    elements,
    appState: Object.fromEntries(KEPT.filter((key) => key in scene.appState).map((key) => [key, scene.appState[key]])),
    files: Object.fromEntries(Object.entries(scene.files).filter(([id]) => used.has(id))),
  }, null, 2);
  const bytes = new TextEncoder().encode(json);
  if (bytes.length > LIMITS.json) throw new BadScene('This board is too large to keep.');
  const encoded = binaryOf(await through(bytes, new CompressionStream('deflate'), Infinity));
  const payload = btoa(JSON.stringify({ version: '1', encoding: 'bstring', compressed: true, encoded }));
  return `<metadata><!-- payload-type:${TYPE} --><!-- payload-version:2 -->${START}${payload}${END}</metadata>`;
}

/** The same picture with this scene inside, in place of the one it had. */
export async function writeScene(svg: string, scene: Scene): Promise<string> {
  const metadata = await metadataOf(scene);
  const at = payloadIn(svg);
  if (at) {
    const from = svg.lastIndexOf('<metadata', at.from);
    const to = svg.indexOf('</metadata>', at.to);
    if (from < 0 || to < 0) throw new BadScene('The scene in this picture is not where it belongs.');
    return svg.slice(0, from) + metadata + svg.slice(to + '</metadata>'.length);
  }
  const root = /<svg(?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*\s*>/u.exec(svg);
  if (!root) throw new BadScene('This is no SVG that a scene can go into.');
  const end = root.index + root[0].length;
  return `${svg.slice(0, end)}<!-- svg-source:excalidraw -->${metadata}${svg.slice(end)}`;
}
