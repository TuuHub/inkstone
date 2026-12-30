// Widgets: something that moves or can be played with, made for one place in
// one text. What was written is a file like any other (`/media/….jsx`), so it
// has versions, goes along in an export and can be changed later. The page made
// from it is kept beside it and answers at `/widget/….jsx`, for frames only.
// Nothing in it can reach the site it stands on: the frame has no origin.

import { drawnFrom, type Drawn, type Reach } from '../../../board/src/drawn.ts';
import type { Ask } from '../../../widgets/src/bring.ts';
import type { Kind } from '../../../widgets/src/code.ts';
import { renew } from '../../../widgets/src/frame.ts';
import { drawerOf, drawnPage, policyShowing, widgetMaker, type Maker } from '../../../widgets/src/make.ts';
import type { Note } from '../../../widgets/src/notes.ts';
import { fitted } from '../shared/fitted.ts';
import { NO_PAGES, type Pages } from './app.ts';
import type { Database } from './db.ts';
import { fetchOut } from './face.ts';
import type { Files } from './files.ts';

export interface Widget {
  src: string;
  title: string;
  /** What it does without. */
  notes: Note[];
  /** Its height at each of `WIDTHS`, or none when it fills whatever it is given. Null until a browser has looked. */
  sizes: number[] | null;
}
interface Row { page: string; title: string; notes: string; sizes: string | null }

const NAME = /^[a-f0-9]{32}\.(?:jsx|html)$/u;
const SCRIPT = /^[a-f0-9]{32}\.js$/u;
const text = async (stream: ReadableStream<Uint8Array>) => new Response(stream).text();

/** What it is kept as. */
const TYPES: Record<Kind, string> = { jsx: 'text/jsx', page: 'text/html', piece: 'text/html', board: 'text/html' };
/** Never for anything in here, wherever it is sent on to. */
const ask: Ask = async (address, { headers, signal }) => {
  const found = await fetchOut(address, signal, headers).catch((error: unknown) => { console.error('widget', address, error instanceof Error ? error.message : error); return null; });
  if (found && !found.response.ok) console.error('widget', address, 'answered', found.response.status);
  return found?.response ?? Response.error();
};

export class Widgets {
  private write: Maker;

  /** `packs`: whether scripts are packed here. Where not, something in front does it. */
  constructor(private db: Database, private files: Files, private pages: Pages, private origin: string, private packs: boolean) {
    this.write = widgetMaker({
      keep: (script) => this.script(script),
      fetch: ask,
      // What the build brings.
      read: async (name) => {
        const response = await pages.file(`/parts/${name}`, new Request(`${origin}/parts/${name}`), {});
        if (!response.ok) throw new Error(`parts/${name} is missing: bun run build makes it`);
        return new Uint8Array(await response.arrayBuffer());
      },
    });
  }

  /** Whether the libraries they are made of are here. They come with the app's pages. */
  get able(): boolean { return this.pages !== NO_PAGES; }

  private async script(bytes: Uint8Array): Promise<string> {
    const kept = await this.files.keepOwn('text/javascript', bytes);
    return kept.replace('/media/', '/widget/');
  }

  private row = (name: string) => this.db.query<Row, [string]>('SELECT page, title, notes, sizes FROM widgets WHERE name = ?').get(name);
  private describe = (name: string, { title, notes, sizes }: Row): Widget => ({ src: `${this.origin}/media/${name}`, title, notes: JSON.parse(notes) as Note[], sizes: sizes === null ? null : JSON.parse(sizes) as number[] });

  /** Takes in what somebody wrote, or an answer it stands in. Throws what is wrong with it. `before`: the code of the one it replaces. */
  async make(said: string, title = '', before = ''): Promise<Widget> {
    const { page, code, kind, title: called, notes } = await this.write(said, title, before);
    const name = (await this.files.keepOwn(TYPES[kind], new TextEncoder().encode(code))).replace('/media/', '');
    // A board that something else draws from now on is drawn otherwise, and may be of another height: a browser has to look again.
    const was = this.row(name);
    const anew = was && drawerOf(was.page) !== drawerOf(page);
    this.db.query(`INSERT INTO widgets (name, page, title, notes) VALUES (?, ?, ?, ?) ON CONFLICT (name) DO UPDATE SET page = excluded.page, notes = excluded.notes${anew ? ', sizes = NULL' : ''}`).run(name, page, called, JSON.stringify(notes));
    return this.describe(name, this.row(name)!);
  }

  /** What was written, by its address. */
  async code(src: string): Promise<string | null> {
    const name = this.nameIn(src);
    const file = name && await this.files.open(name);
    return file ? text(await file.stream()) : null;
  }

  nameIn(src: string): string | null {
    const name = src.split('/').at(-1) ?? '';
    return NAME.test(name) ? name : null;
  }

  /** Made again when only what was written is there, as after bringing files back. */
  private async find(name: string): Promise<Row | null> {
    const row = this.row(name);
    if (row) return row;
    const code = await this.code(name);
    if (code === null) return null;
    await this.make(code).catch((error: unknown) => { console.error('widget', name, error instanceof Error ? error.message : error); });
    return this.row(name);
  }

  /** Those no browser has looked at yet, as an agent makes them. */
  waiting = (): string[] => this.db.query<{ name: string }, []>('SELECT name FROM widgets WHERE sizes IS NULL').all().map(({ name }) => name);

  /**
   * What a browser found that looked at one: how tall it is, and of a board also what was drawn, and by what.
   * The first drawing stays: whoever may write somewhere may send one, and another person's board is not theirs to change.
   */
  async measured(src: string, sizes: unknown, said?: unknown): Promise<boolean> {
    const name = this.nameIn(src);
    const drawn = drawnFrom(said);
    const shows = drawn && await this.write.part('drawn');
    if (!name || !Array.isArray(sizes) || sizes.length > 12 || !sizes.every((one) => Number.isInteger(one) && one > 0 && one < 20_000)) return false;
    // It looked at a page that has been made anew since. The next one looks again.
    const drew = drawerOf(this.row(name)?.page ?? '');
    if (drew && drawn && (said as { drew?: unknown }).drew !== drew) return false;
    return this.db.transaction(() => {
      if (drew && drawn && shows) {
        this.db.query(`INSERT INTO drawings (name, drew, shows, html, reach) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT (name) DO UPDATE SET drew = excluded.drew, shows = excluded.shows, html = excluded.html, reach = excluded.reach WHERE drew <> excluded.drew`).run(name, drew, shows, drawn.html, JSON.stringify(drawn.all));
      }
      return this.db.query('UPDATE widgets SET sizes = ? WHERE name = ?').run(JSON.stringify(sizes), name).changes > 0;
    })();
  }

  known(name: string): number[] | null {
    const sizes = this.db.query<{ sizes: string | null }, [string]>('SELECT sizes FROM widgets WHERE name = ?').get(name)?.sizes;
    return sizes ? JSON.parse(sizes) as number[] : null;
  }

  /** The page of a board with what was drawn of it in it. Null where nobody has drawn it as it is drawn now. */
  private drawn(name: string, page: string): string | null {
    const drew = drawerOf(page);
    const kept = drew && this.db.query<{ shows: string; html: string; reach: string }, [string, string]>('SELECT shows, html, reach FROM drawings WHERE name = ? AND drew = ?').get(name, drew);
    return kept ? drawnPage(page, { html: kept.html, all: JSON.parse(kept.reach) as Reach } satisfies Drawn, kept.shows) : null;
  }

  /** `/widget/…`: the page for a frame, or a script such a page asks for. */
  async serve(name: string, request: Request): Promise<Response> {
    const nothing = () => new Response(null, { status: 404 });
    if (SCRIPT.test(name)) {
      // For frames, which come from nowhere. The app itself takes no script from here.
      if (request.headers.get('sec-fetch-site') === 'same-origin') return nothing();
      const file = await this.files.open(name);
      if (!file) return nothing();
      const zips = this.packs && request.headers.get('accept-encoding')?.includes('gzip');
      const body = await file.stream();
      return new Response(zips ? body.pipeThrough(new CompressionStream('gzip') as unknown as TransformStream<Uint8Array, Uint8Array>) : body, {
        headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding', ...(zips ? { 'Content-Encoding': 'gzip' } : {}) },
      });
    }
    const row = NAME.test(name) ? await this.find(name) : null;
    if (!row) return nothing();
    // For whoever puts the frame there and wants to know how much room it takes.
    const asked = new URL(request.url).searchParams;
    if (asked.has('room')) return Response.json({ sizes: row.sizes === null ? null : JSON.parse(row.sizes) as number[] }, { headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
    // Somebody is about to change it on the screen: with what takes hold of things in it.
    const hand = asked.has('hand') ? `<script src="${await this.write.part('hand')}"></script>` : '';
    // A board is set in the letters of the site (tokens.css). It is given how the site asks for Chinese ones, and does it itself before it measures any: only on a computer
    // without its own, and where there is Chinese on the board or on what it is held against (board/page/view.ts).
    // Readers get what was drawn of it. `whole`: with what draws it, to be looked at for the first time or held against how it was.
    const page = renew((asked.has('whole') ? null : this.drawn(name, row.page)) ?? row.page);
    const shown = drawerOf(row.page) ? page.replace('<head>', () => `<head><script>window.__chinese=${fitted.toString()}</script>`) : page;
    return new Response(shown + hand, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        // What it is in is looked after here, and may be mended.
        'Cache-Control': 'public, max-age=600',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex',
        'Referrer-Policy': 'no-referrer',
        // Opened by itself it is as shut in as in a frame.
        // The pictures on a board are files of this site, which may be one at `http:`.
        'Content-Security-Policy': policyShowing({ pictures: [`${this.origin}/media/`], site: this.origin }, "'self'", `${this.origin}/widget/`),
      },
    });
  }
}
