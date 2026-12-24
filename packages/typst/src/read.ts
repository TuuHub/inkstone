// What somebody wrote in Typst, as Markdown. It is no compiler: what stands in
// the text comes over, with functions of one's own followed as far as they put
// words around words. What only says how something looks is left behind, but for
// the pages themselves, which have a place here. Words are never dropped: of a
// function nobody here knows, what it was given stays.

import { slugify } from '../../import/src/names.ts';
import { placed, type Kind } from '../../text/src/maths.ts';
import { isNumbering, wordsAround } from '../../text/src/numbering.ts';
import { texOf } from './read-maths.ts';
import { LOOKS, PAPERS, setUp, SIZES, SPACINGS, type Look, type PageSetup, type PaperSize } from './setup.ts';
import type { Fact } from './write.ts';

/** A text that was written in Typst. What it did not say is left out. */
export interface Read {
  /** Of the file it was in. */
  path: string;
  /** Its own, or what its file is called. */
  title: string;
  markdown: string;
  description: string;
  authors: string[];
  lang?: string;
  cover?: { src: string; alt: string; caption: string };
  setup?: PageSetup;
  /** How its headings count. */
  numbering?: string;
  facts?: Fact[];
}

/** Markdown. `apart`: it is no part of a line. */
interface Words { md: string; apart: boolean }
interface Call { name: string; args: Args }
interface Args { rest: Value[]; named: Map<string, Value> }
interface Func { names: string[]; usual: Map<string, Value>; body: string; folder: string }
/** A length, a colour, and all else that is only passed on. */
interface Raw { raw: string }
type Value = string | boolean | null | Words | Raw | Call | Func | Value[] | Map<string, Value>;

const isWords = (value: unknown): value is Words => typeof value === 'object' && value !== null && 'md' in value;
const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value !== null && 'raw' in value;
const isCall = (value: unknown): value is Call => typeof value === 'object' && value !== null && 'args' in value;
const isFunc = (value: unknown): value is Func => typeof value === 'object' && value !== null && 'body' in value;
const nothing: Words = { md: '', apart: false };
const line = (md: string): Words => ({ md, apart: false });
const block = (md: string): Words => ({ md: md.trim(), apart: true });

/** Stand-ins for what is only known at the end: what a name leads to, and where the works are listed. */
const [NAME, END] = ['\u0002', '\u0003'];
const WORKS = '\u0004';
/** Where the text begins in one that `toTypst` wrote. What is above it is in fields. */
const BEGIN = '\u0005';
/** What stands for a place because it counts, such as `Section 2.1` or `第二题（1）`. */
const A_NUMBER = /^(?:第.{1,8}|.{0,20}\d[\d.]*(?:[(（]\w{1,2}[)）])?)$/u;

const safe = (text: string) => text.replace(/[\\*_`[\]<>~$|{}]/gu, '\\$&');
/** At the beginning of a line some signs say more. */
const begun = (md: string) => md.replace(/^(\s*)(#{1,6}(?=\s)|[-+](?=\s)|:(?=::|\s))/u, '$1\\$2').replace(/^(\s*\d+)([.)])(?=\s)/u, '$1\\$2');
const plain = (md: string) => md.replace(/\u0002[^\u0003]*\u0003/gu, '').replace(/\*\*|(?<!\\)[*_`]|<\/?\w+>/gu, '').replace(/\\(?=[\p{P}\p{S}])/gu, '').replace(/\s+/gu, ' ').trim();
const oneLine = (md: string) => md.trim().replace(/\s*\\?\n\s*/gu, ' ');
const fenced = (text: string, info = '') => { const marks = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/gu)].map(([run]) => run.length + 1))); return `${marks}${info}\n${text}\n${marks}`; };
const coded = (text: string) => { const marks = '`'.repeat(Math.max(0, ...[...text.matchAll(/`+/gu)].map(([run]) => run.length)) + 1); const pad = /^`|`$/u.test(text) ? ' ' : ''; return text ? `${marks}${pad}${text}${pad}${marks}` : ''; };
const quotedBy = (md: string) => md.split('\n').map((one) => `> ${one}`.trimEnd()).join('\n');
const joinPath = (folder: string, path: string) => {
  const steps: string[] = [];
  for (const step of (path.startsWith('/') ? path : `${folder}/${path}`).split('/')) if (step === '..') steps.pop(); else if (step && step !== '.') steps.push(step);
  return steps.join('/');
};
const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');

const SIGNS: Record<string, string> = { 'arrow.r': '→', 'arrow.l': '←', 'arrow.t': '↑', 'arrow.b': '↓', 'arrow.l.r': '↔', 'arrow.r.double': '⇒', 'dash.em': '—', 'dash.en': '–', 'dots.h': '…', times: '×', copyright: '©', degree: '°', 'space.nobreak': '\u00a0', checkmark: '✓', bullet: '•', section: '§', plus: '+', minus: '−', 'plus.minus': '±', approx: '≈', 'lt.eq': '≤', 'gt.eq': '≥' };
/** Around words in a line. */
const AROUND: Record<string, [string, string]> = { strong: ['**', '**'], emph: ['*', '*'], underline: ['<u>', '</u>'], strike: ['~~', '~~'], highlight: ['<mark>', '</mark>'], sub: ['<sub>', '</sub>'], super: ['<sup>', '</sup>'] };
/** They say nothing. */
const SILENT = new Set(['v', 'h', 'pagebreak', 'colbreak', 'parbreak', 'counter', 'state', 'numbering', 'here', 'locate', 'query', 'hide', 'place.flush', 'panic', 'assert', 'measure', 'datetime', 'rgb', 'luma', 'cmyk', 'color', 'stroke', 'gradient', 'tiling', 'curve', 'polygon', 'circle', 'ellipse', 'square', 'csv', 'json', 'yaml', 'toml', 'xml', 'read', 'calc', 'range', 'outline.entry', 'sys', 'eval', 'plugin', 'regex', 'selector', 'label', 'math', 'smartquote', 'title', 'line.break', 'repeat']);

/** What the whole document says of itself, wherever it stands. */
interface Told {
  title: string;
  about: string;
  /** The same as it was written, which belongs into the text. */
  abstract: string;
  authors: string[];
  lang: string;
  sheet: PageSetup;
  /** How its headings count. */
  numbering: string;
  facts: Fact[];
  /** The first words that were written large. */
  large: string;
  labels: Map<string, { kind: Kind | 'heading'; words: string }>;
  /** The picture over the title, as `toTypst` writes one. */
  cover: string;
  bib: string | null;
  notes: string[];
  /** By the name a note has, to be meant again. */
  noted: Map<string, number>;
}

class Reader {
  private at = 0;
  constructor(private text: string, private folder: string, private names: Map<string, Value>, private told: Told, private files: Map<string, string>, private depth = 0) {}
  private get next() { return this.text[this.at] ?? ''; }
  private takes(pattern: RegExp): RegExpExecArray | null {
    pattern.lastIndex = this.at;
    const found = pattern.exec(this.text);
    if (found) this.at += found[0].length;
    return found;
  }
  private skip(): void { this.takes(/(?:\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/)+/uy); }

  // --- Words ---------------------------------------------------------------------

  /** As far as `end`, which is passed: a bracket, or the sign that ends bold and italic, which no paragraph goes over. */
  words(end = ''): Words {
    const blocks: string[] = [];
    /** Those a list goes on in, by how far in its sign stood. */
    let lists: { col: number; pad: string; kind: string }[] = [];
    let now = '';
    let apart = false;
    /** The kind of what was put last, for what may touch it. */
    let last = '';
    let isNew = true;
    let empty = false;
    let mark = '';
    const pad = () => lists.map((list) => list.pad).join('');
    const put = (md: string, kind = '', tight = false) => {
      if (!md.trim()) return;
      const inside = md.replace(/\n(?=.)/gu, `\n${pad()}`);
      const text = mark ? mark + inside : pad() + inside;
      mark = '';
      const again = kind === '' && /^(?:- |1\. )/u.test(md) && (last === '- ' || last === '1. ') && md.startsWith(last);
      if (blocks.length) blocks.push(again && !empty ? '\n' : tight && last === kind && !empty ? '\n' : last === 'item' && kind === 'item' && !tight ? `\n\n` : '\n\n');
      blocks.push(text);
      last = kind || /^(?:- |1\. )/u.exec(md)?.[0] || '';
      empty = false;
    };
    const settle = (kind = '') => {
      const md = now.replace(/[^\S\n]+(?=\n)|^\s+|[^\S\u00a0]+$/gu, '');
      now = '';
      if (md || mark) put(begun(md) || '\u200b', kind || (mark ? 'item' : ''), Boolean(mark));
    };
    while (this.at < this.text.length) {
      if (isNew) {
        const from = this.at;
        const col = this.takes(/[^\S\n]*/uy)![0].length;
        isNew = false;
        if (this.next === '\n') { this.at += 1; settle(); empty = true; isNew = true; if (end === '*' || end === '_') return { md: blocks.join(''), apart }; continue; }
        if (this.takes(/\/\/[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/[^\S\n]*\n/uy)) { isNew = true; continue; }
        if (!this.next || this.next === end) { continue; }
        const inside = lists.filter((list) => list.col < col);
        const item = this.takes(/(?:-|\+|\d+\.)(?=\s)[^\S\n]*/uy)?.[0].trim();
        const deep = from === 0 || this.text[from - 1] === '\n' ? col : 0;
        if (item) {
          settle();
          apart = true;
          lists = lists.filter((list) => list.col < deep);
          const kind = item === '-' ? '-' : '1';
          const sign = item === '-' ? '- ' : `${item === '+' ? '1.' : item} `;
          const state = this.takes(/\[([ xX/-])\](?=\s)\s*/uy)?.[1];
          // A list of another kind is another list.
          mark = `${pad()}${sign}${state ? `[${/x/iu.test(state) ? 'x' : ' '}] ` : ''}`;
          if (last !== 'item' && blocks.length) empty = true;
          lists.push({ col: deep, pad: ' '.repeat(sign.length), kind });
          continue;
        }
        const heading = this.takes(/(=+)[^\S\n]+/uy)?.[1];
        const term = !heading && this.takes(/\/[^\S\n]+(?=[^\n:]+:)/uy);
        if (heading || term || (inside.length < lists.length && !now.trim())) { settle(); lists = heading || term ? [] : inside; }
        else if (inside.length < lists.length) { settle(); lists = inside; }
        if (heading) {
          const [said, name] = this.oneLine(end);
          if (name) this.told.labels.set(name, { kind: 'heading', words: plain(said) });
          if (said) { apart = true; put(`${'#'.repeat(Math.min(6, heading.length))} ${oneLine(said)}${name ? `${NAME}=${name}${END}` : ''}`, 'heading'); }
          continue;
        }
        if (term) {
          const [said] = this.oneLine(':');
          this.at += 1;
          now = `**${said.trim()}**: `;
          this.takes(/[^\S\n]+/uy);
          continue;
        }
      }
      if (end && this.next === end) { this.at += 1; settle(); return { md: blocks.join(''), apart: apart || blocks.filter((one) => one.trim()).length > 1 }; }
      if (this.next === '\n') {
        this.at += 1;
        isNew = true;
        // Lines of one paragraph. Between two Chinese signs there is no room.
        if (now && !/\\\n$/u.test(now) && !(/[\p{Script=Han}，。、；：？！”’）》」]$/u.test(now) && /^\s*[\p{Script=Han}，。、；：？！“‘（《「]/u.test(this.text.slice(this.at, this.at + 40)))) now += ' ';
        continue;
      }
      const said = this.part(now, end);
      const name = said.apart ? this.takes(/\s*<([\p{L}\p{N}_:.-]+)>/uy)?.[1] : this.takes(/<([\p{L}\p{N}_:.-]+)>/uy)?.[1];
      if (name) said.md = this.labelled(said.md, name);
      if (said.apart) { settle(); apart = true; put(said.md.trim()); } else now += said.md;
    }
    settle();
    return { md: blocks.join(''), apart: apart || blocks.filter((one) => one.trim()).length > 1 };
  }

  /** The rest of a line, and the name it has. */
  private oneLine(end: string): [string, string] {
    let all = '';
    let name = '';
    while (this.at < this.text.length && this.next !== '\n' && !(end && this.next === end)) {
      const label = this.takes(/\s*<([\p{L}\p{N}_:.-]+)>/uy);
      if (label) { name = label[1]!; continue; }
      all += this.part(all, end).md;
    }
    return [all, name];
  }

  /** What a name stands for goes with the thing it follows. */
  private labelled(md: string, name: string): string {
    const kind: Kind | null = md.startsWith('$$\n') ? 'equation' : md.startsWith('![') ? 'figure' : /^\|/u.test(md) ? 'table' : null;
    if (!kind) return md;
    const id = placed(name, kind);
    this.told.labels.set(name, { kind, words: id });
    if (kind === 'equation') return `${md} {#${id}}`;
    if (kind === 'table') return /\n\n: /u.test(md) ? `${md} {#${id}}` : `${md}\n\n:  {#${id}}`;
    return / "((?:\\.|[^"\\])*)"\)$/u.test(md) ? md.replace(/"\)$/u, ` {#${id}}")`) : md.replace(/\)$/u, ` "{#${id}}")`);
  }

  /** One thing in a line. */
  private part(before: string, end: string): Words {
    const { next } = this;
    const ahead = this.text[this.at + 1] ?? '';
    if (this.takes(/\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/uy)) return nothing;
    if (next === '\\') {
      const code = this.takes(/\\u\{([\da-f]+)\}/iuy)?.[1];
      if (code) return line(safe(String.fromCodePoint(Math.min(0x10ffff, parseInt(code, 16)))));
      this.at += 1;
      if (!this.next || /\s/u.test(this.next)) { this.takes(/[^\S\n]*\n?[^\S\n]*/uy); return line('\\\n'); }
      const sign = String.fromCodePoint(this.text.codePointAt(this.at)!);
      this.at += sign.length;
      return line(safe(sign));
    }
    if (next === '`') return this.raw();
    if (next === '$') return this.maths();
    if ((next === '*' || next === '_') && !(/[\p{L}\p{N}]$/u.test(before) && /[\p{L}\p{N}]/u.test(ahead) && !/\p{Script=Han}/u.test(before.at(-1)! + ahead))) {
      this.at += 1;
      const from = this.at;
      const notes = this.told.notes.length;
      const said = this.words(next).md.trim();
      // One that nothing closes is only a sign.
      if (this.text[this.at - 1] !== next) { this.at = from; this.told.notes.length = notes; return line(safe(next)); }
      const mark = next === '*' ? '**' : '*';
      return line(said && `${mark}${said}${mark}`);
    }
    if (next === '#' && /[\p{L}_("[{$]/u.test(ahead)) return this.code();
    if (next === '@') {
      const name = this.takes(/@([\p{L}\p{N}_](?:[\p{L}\p{N}_:.-]*[\p{L}\p{N}_-])?)/uy)?.[1];
      if (name) {
        const more = this.next === '[' ? (this.at += 1, plain(this.words(']').md)) : '';
        return line(`${NAME}${name}${more ? ` ${more}` : ''}${END}`);
      }
    }
    const address = this.takes(/https?:\/\/[^\s\])}>"]*[^\s\])}>".,;:!?]/uy)?.[0];
    if (address) return line(address);
    if (this.takes(/---/uy)) return line('—');
    if (this.takes(/--/uy)) return line('–');
    if (this.takes(/-\?/uy)) return nothing;
    if (this.takes(/\.\.\./uy)) return line('…');
    if (this.takes(/~/uy)) return line('\u00a0');
    if (next === '"' || next === "'") {
      this.at += 1;
      const opens = !before || /[\s([{“‘—–-]$/u.test(before) || (/\p{Script=Han}$/u.test(before) && next === '"' && (before.match(/[“”]/gu)?.length ?? 0) % 2 === 0);
      return line(next === '"' ? (opens ? '“' : '”') : opens && !/\d/u.test(this.next) ? '‘' : '’');
    }
    // As much as is only words.
    const run = this.takes(/(?:(?!https?:\/\/)[^\s\\`$*_#@\-.~"'/<\]:])+|[^\S\n]+/uy)?.[0];
    if (run && !(end === ':' && run.includes(':'))) return line(/^\s/u.test(run) ? ' ' : safe(run));
    this.at += 1;
    return line(safe(next));
  }

  private raw(): Words {
    const marks = this.takes(/`+/uy)![0];
    if (marks.length === 2) return nothing;
    const to = this.text.indexOf(marks, this.at);
    let said = this.text.slice(this.at, to < 0 ? undefined : to);
    this.at = to < 0 ? this.text.length : to + marks.length;
    if (marks.length === 1) return line(coded(said.replace(/\s*\n\s*/gu, ' ')));
    const lang = /^[\w+#.-]+/u.exec(said)?.[0] ?? '';
    said = said.slice(lang.length);
    if (!said.includes('\n')) return line(coded(said.trim() || lang));
    const rows = said.replace(/^[^\S\n]*\n|\n[^\S\n]*$/gu, '').split('\n');
    const deep = Math.min(...rows.filter((row) => row.trim()).map((row) => /^\s*/u.exec(row)![0].length));
    return block(fenced(rows.map((row) => row.slice(Number.isFinite(deep) ? deep : 0)).join('\n'), lang));
  }

  private maths(): Words {
    const said = this.takes(/\$((?:\\[\s\S]|"(?:\\.|[^"\\])*"|[^$\\"])*)\$?/uy)![1]!;
    const tex = texOf(said, (name) => {
      const value = this.names.get(name);
      return isWords(value) ? /^\$([^$]+)\$$/u.exec(value.md)?.[1] ?? `\\text{${plain(value.md)}}` : typeof value === 'string' ? `\\text{${value}}` : isRaw(value) && /^[\d.]+$/u.test(value.raw) ? value.raw : undefined;
    });
    if (!tex) return nothing;
    return /^\s[\s\S]*\s$/u.test(said) ? block(`$$\n${tex}\n$$`) : line(`$${tex}$`);
  }

  // --- Code ----------------------------------------------------------------------

  /** `#` in a text, and what follows it. */
  private code(): Words {
    this.at += 1;
    const said = this.statement(true);
    this.takes(/;/uy);
    return this.shown(said);
  }

  /** A whole statement. `inText`: a line of the text goes on behind it. */
  private statement(inText: boolean): Value {
    const word = this.takes(/(?:let|set|show|import|include|if|for|while|context|return|break|continue)(?![\p{L}\p{N}_-])/uy)?.[0];
    const gone = () => { if (inText) this.takes(/[^\S\n]*(?=\n)/uy); return nothing; };
    switch (word) {
      case 'let': { this.skip(); this.define(); return gone(); }
      case 'set': { this.skip(); const said = this.value(false, true); if (isCall(said)) this.set(said); if (this.takes(/\s*if\b/uy)) { this.skip(); this.value(true); } return gone(); }
      case 'show': { this.skip(); this.show(); return gone(); }
      case 'import': { this.skip(); this.bring(); return gone(); }
      case 'include': { this.skip(); return this.include(this.value(false)); }
      case 'context': case 'return': { this.skip(); return this.value(!inText); }
      case 'break': case 'continue': return nothing;
      case 'if': {
        this.skip();
        const is = this.value(true);
        this.skip();
        const yes = this.value(false);
        let no: Value = nothing;
        const from = this.at;
        this.skip();
        if (this.takes(/else(?![\w-])/uy)) { this.skip(); no = /if\b/uy.test(this.text.slice(this.at, this.at + 3)) ? this.statement(inText) : this.value(false); } else this.at = from;
        return is === false || is === null ? no : yes;
      }
      case 'while': { this.skip(); this.value(true); this.skip(); this.value(false); return nothing; }
      case 'for': {
        this.skip();
        const names = this.takes(/\(([^)]*)\)|[\p{L}_][\p{L}\p{N}_-]*/uy);
        this.skip(); this.takes(/in\b/uy); this.skip();
        const all = this.value(true);
        this.skip();
        const body = this.takesSource();
        const each = Array.isArray(all) ? all : all instanceof Map ? [...all].map(([key, value]) => [key, value] as Value) : [];
        return this.together(each.slice(0, 500).map((one) => this.inside(body, names?.[1] ? new Map(names[1].split(',').map((name, index) => [name.trim(), Array.isArray(one) ? one[index] ?? null : null])) : new Map([[names?.[0] ?? '', one]]))));
      }
      default: return this.value(!inText);
    }
  }

  /** A value that follows, as it stands there. */
  private takesSource(): string {
    const from = this.at;
    const [names, told] = [this.names, this.told];
    this.names = new Map(names);
    this.told = { ...structuredClone({ ...told, labels: null, noted: null }), labels: new Map(), noted: new Map() } as unknown as Told;
    this.statement(false);
    [this.names, this.told] = [names, told];
    return this.text.slice(from, this.at);
  }
  /** Something of this text, or of another, read where these names stand for that. */
  private inside(source: string, names: Map<string, Value>, folder = this.folder): Value {
    if (this.depth > 40) return nothing;
    return new Reader(source, folder, new Map([...this.names, ...names]), this.told, this.files, this.depth + 1).statement(false);
  }

  private define(): void {
    if (this.next === '(') {
      const names = this.takes(/\(([^)]*)\)/uy)?.[1]?.split(',').map((name) => name.trim()) ?? [];
      if (!this.takes(/\s*=\s*/uy)) return;
      const all = this.value(true);
      names.forEach((name, index) => { if (name && !name.startsWith('..')) this.names.set(name, Array.isArray(all) ? all[index] ?? null : all instanceof Map ? all.get(name) ?? null : null); });
      return;
    }
    const name = this.takes(/[\p{L}_][\p{L}\p{N}_-]*/uy)?.[0];
    if (!name) return;
    const takes = this.next === '(' ? this.parameters() : null;
    if (!this.takes(/\s*=\s*/uy)) { this.names.set(name, null); return; }
    if (takes) { this.names.set(name, { ...takes, body: this.takesSource(), folder: this.folder }); return; }
    this.names.set(name, this.value(true));
  }
  private parameters(): Pick<Func, 'names' | 'usual'> {
    const names: string[] = [];
    const usual = new Map<string, Value>();
    this.at += 1;
    for (;;) {
      this.skip();
      const name = this.takes(/(?:\.\.)?[\p{L}_][\p{L}\p{N}_-]*|\.\./uy)?.[0];
      if (name && this.takes(/\s*:\s*/uy)) usual.set(name, this.value(true)); else if (name) names.push(name);
      this.skip();
      if (this.takes(/,/uy)) continue;
      if (!this.takes(/\)/uy)) this.at += 1;
      return { names, usual };
    }
  }

  /** How it looks is left behind, but for a template around the whole, which is told the title and who wrote it. */
  private show(): void {
    if (this.next !== ':') { const { told } = this; this.told = { ...told, sheet: {} }; this.value(false); this.told = told; }
    if (!this.takes(/\s*:\s*/uy)) return;
    const isWhole = /show\s*:\s*$/u.test(this.text.slice(Math.max(0, this.at - 20), this.at));
    if (!isWhole) {
      const { told } = this;
      this.told = { ...told, sheet: {}, large: told.large || ' ' };
      this.takes(/set\s+/uy);
      this.value(false);
      if (this.takes(/\s*if\b/uy)) { this.skip(); this.value(true); }
      this.told = told;
      return;
    }
    const said = this.value(false, true);
    if (!isCall(said)) return;
    const { named } = said.args;
    const say = (...names: string[]) => names.map((name) => named.get(name)).find((value) => value !== undefined && value !== null);
    this.told.title ||= plain(this.textOf(say('title', 'doc-title', 'subject', 'course')));
    const about = this.textOf(say('abstract', 'summary')).trim();
    if (about && !this.told.about) { this.told.about = plain(about); this.told.abstract = about; }
    const who = say('authors', 'author', 'name', 'student');
    if (who !== undefined) this.told.authors.push(...this.people(who));
    const list = say('bibliography', 'bibliography-file', 'bib');
    if (typeof list === 'string') this.told.bib ??= this.files.get(joinPath(this.folder, list)) ?? this.told.bib;
  }
  private people(value: Value): string[] {
    if (Array.isArray(value)) return value.flatMap((one) => this.people(one));
    if (value instanceof Map) return value.has('name') ? this.people(value.get('name')!) : [...value.keys()];
    const name = plain(this.textOf(value));
    return name ? [name] : [];
  }

  private set({ name, args: { rest, named } }: Call): void {
    const { told } = this;
    const more = (sheet: PageSetup) => { told.sheet = setUp(told.sheet, sheet) ?? {}; };
    const long = (value: Value | undefined, em = 10.5): number | null => { const [, size, unit] = isRaw(value) ? /^(-?[\d.]+)(mm|cm|in|pt|em)$/u.exec(value.raw) ?? [] : []; return size ? Number(size) * ({ mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, em: em * 25.4 / 72 }[unit!]!) : null; };
    const near = <N extends number>(all: readonly N[], to: number): N => all.reduce((best, one) => (Math.abs(one - to) < Math.abs(best - to) ? one : best));
    if (name === 'document') {
      told.title ||= plain(this.textOf(named.get('title')));
      if (named.has('author')) told.authors = this.people(named.get('author')!);
      told.about ||= plain(this.textOf(named.get('description')));
    } else if (name === 'page') {
      const paper = named.get('paper') ?? rest[0];
      const size = typeof paper === 'string' ? ({ 'us-letter': 'letter', 'iso-b5': 'b5' }[paper] ?? paper) : '';
      if (size in PAPERS) more({ paper: size as PaperSize });
      const margin = named.get('margin');
      const edge = long(margin instanceof Map ? margin.get('x') ?? margin.get('right') ?? margin.get('left') ?? margin.get('rest') : margin);
      if (edge !== null) more({ margins: edge < 19 ? 'narrow' : edge > 27 ? 'wide' : 'usual' });
      const columns = named.get('columns');
      if (isRaw(columns)) more({ columns: columns.raw === '2' ? 2 : 1 });
      const pages = named.get('numbering');
      if (typeof pages === 'string') more({ footer: /1.*1/u.test(pages) ? '{page} / {pages}' : '{page}' });
      for (const at of ['header', 'footer'] as const) {
        const said = named.get(at);
        const words = isWords(said) && !said.apart ? plain(said.md) : '';
        if (words) more({ [at]: words.slice(0, 300) });
      }
    } else if (name === 'text') {
      const size = long(named.get('size') ?? rest.find((one) => isRaw(one) && /pt$/u.test(one.raw)));
      if (size !== null) more({ size: near(SIZES, size / 25.4 * 72) });
      const lang = named.get('lang');
      if (typeof lang === 'string') told.lang = lang;
      const font = named.get('font');
      const first = String(Array.isArray(font) ? font.find((one) => typeof one === 'string') ?? '' : font ?? '');
      if (/kai|楷/iu.test(first)) more({ font: 'kai' });
      else if (/mono|courier|consolas/iu.test(first)) more({ font: 'mono' });
      else if (/serif|times|roman|libertinus|garamond|computer modern|latin modern|cmu|stix|georgia|palatino|cambria|song|ming|宋|明/iu.test(first) && !/sans/iu.test(first)) more({ font: 'serif' });
      else if (first) more({ font: 'sans' });
    } else if (name === 'par') {
      const lead = long(named.get('leading'), 1 / (25.4 / 72));
      if (lead !== null) more({ spacing: near(SPACINGS, (lead + 0.7) / (/^(?:zh|ja|ko)/u.test(told.lang) ? 1.3 : 1.2)) });
      const first = named.get('first-line-indent');
      const none = isRaw(first) && /^0/u.test(first.raw);
      // Once lines are set in, those without are some part of it.
      if (first !== undefined && !(none && told.sheet.indent)) more({ indent: !none });
    } else if (name === 'heading' && named.has('numbering')) told.numbering = typeof named.get('numbering') === 'string' ? 'sections' : this.wordsAround() ?? told.numbering;
  }

  /** What `toTypst` says of a text it wrote. */
  private itself(said: Map<string, Value>): boolean {
    const look = said.get('look');
    if (LOOKS.some((one) => one === look)) this.told.sheet = { ...this.told.sheet, look: look as Look };
    const facts = said.get('facts');
    const pairs = Array.isArray(facts) ? facts.filter((one): one is string[] => Array.isArray(one) && one.length === 2 && one.every((part) => typeof part === 'string')) : [];
    this.told.facts = pairs.slice(0, 20).map(([name, value]) => ({ name: name!.slice(0, 80), value: value!.slice(0, 500) }));
    return Boolean(this.told.sheet.look || pairs.length);
  }

  /** How questions count in a text that `toTypst` wrote. */
  private wordsAround(): string | null {
    const [, said] = /^#set heading\(numbering: \(\.\.at\) => \{\n.*\n  if at\.len\(\) == 1 \{ (.+) \} else if /mu.exec(this.text) ?? [];
    const words = said && [...said.matchAll(/(numbering)\("一", at\.first\(\)\)|(str)\(at\.first\(\)\)|"((?:[^"\\]|\\.)*)"/gu)].map(([, han, n, text]) => (han ? '{一}' : n ? '{n}' : text!.replace(/\\(.)/gu, '$1'))).join('');
    return !words || !isNumbering(words) ? null : words === wordsAround('questions', this.told.lang) ? 'questions' : words;
  }

  /** Functions of one's own can stand in a file beside it. What comes from elsewhere is not known here. */
  private bring(): void {
    const from = this.value(false);
    this.takes(/\s*as\s+[\w-]+/uy);
    if (this.takes(/\s*:\s*/uy)) { if (!this.takes(/\(([^)]*)\)/uy)) this.takes(/[^\n;]*/uy); }
    const path = typeof from === 'string' ? joinPath(this.folder, from) : '';
    const text = this.files.get(path);
    if (text === undefined || this.depth > 40) return;
    new Reader(text, folderOf(path), this.names, { ...this.told, sheet: {} }, this.files, this.depth + 1).words();
  }
  private include(from: Value): Value {
    const path = typeof from === 'string' ? joinPath(this.folder, from) : '';
    const text = this.files.get(path);
    if (text === undefined || this.depth > 40) return nothing;
    const said = new Reader(text, folderOf(path), new Map(this.names), this.told, this.files, this.depth + 1).words();
    return { ...said, apart: true };
  }

  /** `free`: signs between values belong to it. `kept`: a function is not called but told, for `set` and `show`. */
  private value(free: boolean, kept = false): Value {
    let left = this.single(kept);
    while (free) {
      const from = this.at;
      this.takes(/[^\S\n]+/uy);
      const sign = this.takes(/==|!=|<=|>=|\+=|-=|\*=|\/=|=(?!>)|[+*/<>]|-(?!-)|(?:and|or|in|not\s+in)(?![\w-])/uy)?.[0];
      if (!sign) { this.at = from; break; }
      this.skip();
      if (/^[+-]?=$/u.test(sign)) {
        const name = isRaw(left) ? left.raw : '';
        const right = this.value(true);
        if (sign === '=' && this.names.has(name)) this.names.set(name, right);
        return nothing;
      }
      const right = this.single();
      left = sign === '+' ? this.sum(left, right) : sign === '==' ? this.textOf(left) === this.textOf(right) && this.isKnown(left) && this.isKnown(right) ? true : this.isKnown(left) && this.isKnown(right) ? false : { raw: '' } : sign === '!=' ? (this.isKnown(left) && this.isKnown(right) ? this.textOf(left) !== this.textOf(right) || (left === null) !== (right === null) : { raw: '' }) : { raw: '' };
    }
    return left;
  }
  private isKnown = (value: Value): boolean => value === null || typeof value === 'string' || typeof value === 'boolean' || isWords(value) || (isRaw(value) && Boolean(value.raw));
  private sum(left: Value, right: Value): Value {
    if (typeof left === 'string' && typeof right === 'string') return left + right;
    if (Array.isArray(left) && Array.isArray(right)) return [...left, ...right];
    if (left instanceof Map && right instanceof Map) return new Map([...left, ...right]);
    if (isRaw(left) && isRaw(right)) return { raw: '' };
    return this.together([left, right]);
  }

  private single(kept = false): Value {
    let value = this.first(kept);
    for (;;) {
      if (kept && isCall(value)) return value;
      const field = this.takes(/\s*\.(?=[\p{L}_])([\p{L}_][\p{L}\p{N}_-]*)/uy) ?? null;
      if (field) { value = this.fieldOf(value, field[1]!); continue; }
      if ((this.next === '(' || this.next === '[') && isFunc(value)) { value = this.follow(value, this.given()); continue; }
      return value;
    }
  }
  private fieldOf(value: Value, name: string): Value {
    const args = this.next === '(' || this.next === '[' ? this.given() : null;
    if (value instanceof Map && !args) return value.get(name) ?? null;
    if (value instanceof Map && name === 'at') return value.get(String(args!.rest[0])) ?? args!.named.get('default') ?? null;
    if (value instanceof Map && name === 'pairs') return [...value].map(([key, one]) => [key, one] as Value);
    if (value instanceof Map && (name === 'keys' || name === 'values')) return [...value[name]()] as Value[];
    if (Array.isArray(value)) {
      const [one] = args?.rest ?? [];
      if (name === 'join') return this.together(value.flatMap((part, index) => (index && one !== undefined ? [one, part] : [part])));
      if (name === 'map' && isFunc(one)) return value.map((part) => this.follow(one, { rest: [part], named: new Map() }));
      if (name === 'flatten') return value.flat(9) as Value[];
      if (name === 'at') return value.at(Number(isRaw(one) ? one.raw : 0)) ?? null;
      if (name === 'first') return value[0] ?? null;
      if (name === 'last') return value.at(-1) ?? null;
      if (name === 'len') return { raw: String(value.length) };
      if (name === 'enumerate') return value.map((part, index) => [{ raw: String(index) }, part] as Value);
      return value;
    }
    if (typeof value === 'string') return name === 'split' ? value.split(typeof args?.rest[0] === 'string' ? args.rest[0] : /\s+/u) : value;
    if (isFunc(value) && name === 'with') return { ...value, usual: new Map([...value.usual, ...args?.named ?? []]) };
    return isWords(value) ? value : { raw: '' };
  }

  private first(kept: boolean): Value {
    const { next } = this;
    if (next === '"') { const said = this.takes(/"((?:\\[\s\S]|[^"\\])*)"?/uy)![1]!; return said.replace(/\\u\{([\da-f]+)\}/giu, (_, code: string) => String.fromCodePoint(parseInt(code, 16))).replace(/\\([\s\S])/gu, (_, sign: string) => ({ n: '\n', t: '\t', r: '' }[sign] ?? sign)); }
    if (next === '[') {
      this.at += 1;
      const source = this.bracketed();
      const said = new Reader(source, this.folder, new Map(this.names), this.told, this.files, this.depth + 1).words();
      // The space at its edges is a space in the line it stands in.
      return said.apart ? said : line(said.md ? `${/^\s/u.test(source) ? ' ' : ''}${said.md}${/\s$/u.test(source) ? ' ' : ''}` : source && ' ');
    }
    if (next === '$') return this.maths();
    if (next === '`') return this.raw();
    if (next === '{') return this.many();
    if (next === '(') return this.list();
    if (this.takes(/(?:not|context)(?![\w-])\s*/uy)) return { raw: this.textOf(this.single()) && '' };
    const number = this.takes(/[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:%|[a-z]{1,3})?/uy)?.[0];
    if (number) return { raw: number };
    if (this.takes(/<[\p{L}\p{N}_:.-]+>/uy)) { const name = this.text.slice(0, this.at).match(/<([^<>]+)>$/u)![1]!; return { raw: `<${name}>` }; }
    if (this.takes(/\.\./uy)) { const all = this.single(); return { name: '..', args: { rest: [all], named: new Map() } }; }
    if (/^(?:if|for|while)(?![\p{L}\p{N}_-])/u.test(this.text.slice(this.at, this.at + 7))) return this.statement(false);
    const name = this.takes(/[\p{L}_][\p{L}\p{N}_-]*/uy)?.[0];
    if (!name) { this.at += 1; return nothing; }
    if (name === 'none') return null;
    if (name === 'auto') return { raw: 'auto' };
    if (name === 'true' || name === 'false') return name === 'true';
    if (this.takes(/\s*=>\s*/uy)) return { names: [name], usual: new Map(), body: this.takesSource(), folder: this.folder };
    const own = this.names.get(name);
    if (own !== undefined && !(isFunc(own) && ['task', 'work', 'cover'].includes(name))) {
      if (kept && isFunc(own) && !/[[(]/u.test(this.next)) { const more = this.takes(/\.with(?=\()/uy); return { name, args: more ? this.given() : { rest: [], named: new Map() } }; }
      return own;
    }
    let whole = name;
    for (;;) {
      const more = this.takes(/\.([\p{L}_][\p{L}\p{N}_-]*)/uy)?.[1];
      if (!more) break;
      if (more === 'with') continue;
      whole += `.${more}`;
      if (this.next === '(') break;
    }
    if (this.next === '(' || this.next === '[') {
      const args = this.given();
      return kept ? { name: whole, args } : this.call(whole, args);
    }
    if (whole.startsWith('sym.')) return SIGNS[whole.slice(4)] ?? '';
    return whole === 'linebreak' ? line('\\\n') : { raw: whole };
  }

  /** All up to the bracket that closes this one. */
  private bracketed(): string {
    const from = this.at;
    let deep = 1;
    while (this.at < this.text.length) {
      if (this.takes(/\\[\s\S]|(`{3,})[\s\S]*?\1|`[^`]*`|https?:\/\/[^\s\])]*|\/\/[^\n]*|\/\*[\s\S]*?\*\/|[^\\`[\]/h]+/uy)) continue;
      if (this.next === '[') deep += 1;
      if (this.next === ']') { deep -= 1; if (!deep) break; }
      this.at += 1;
    }
    this.at += 1;
    return this.text.slice(from, this.at - 1);
  }

  /** `{ … }`: what its lines come to, together. */
  private many(): Value {
    this.at += 1;
    const names = this.names;
    this.names = new Map(names);
    const all: Value[] = [];
    for (;;) {
      this.takes(/(?:[\s;]|\/\/[^\n]*|\/\*[\s\S]*?\*\/)+/uy);
      if (!this.next || this.takes(/\}/uy)) break;
      const from = this.at;
      all.push(this.statement(false));
      if (this.at === from) this.at += 1;
    }
    for (const [name, value] of this.names) if (names.has(name) && names.get(name) !== value && !isFunc(value)) names.set(name, value);
    this.names = names;
    const said = all.filter((one) => one !== null && !(isWords(one) && !one.md) && !(isRaw(one) && !one.raw));
    return said.length === 1 ? said[0]! : said.length ? this.together(said) : nothing;
  }

  /** `( … )`: a value, several, or several with names. A function, when an arrow follows. */
  private list(): Value {
    const from = this.at;
    const close = this.closing();
    if (/^\s*=>/u.test(this.text.slice(close + 1, close + 20))) {
      const takes = this.parameters();
      this.takes(/\s*=>\s*/uy);
      return { ...takes, body: this.takesSource(), folder: this.folder };
    }
    this.at = from;
    const { rest, named } = this.given();
    if (named.size) return named;
    const inside = this.text.slice(from + 1, this.at - 1).trim();
    return rest.length === 1 && !inside.endsWith(',') ? rest[0]! : inside === ':' ? new Map() : rest;
  }
  /** Where the bracket that opens here closes. */
  private closing(): number {
    let deep = 0;
    for (const found of this.text.slice(this.at).matchAll(/"(?:\\.|[^"\\])*"|[([{]|[)\]}]/gsu)) {
      if (/^[([{]$/u.test(found[0])) deep += 1;
      else if (/^[)\]}]$/u.test(found[0]) && --deep === 0) return this.at + found.index;
    }
    return this.text.length;
  }

  /** What a function is given: in round brackets, and in any square ones after them. */
  private given(): Args {
    const args: Args = { rest: [], named: new Map() };
    if (this.next === '(') {
      this.at += 1;
      for (;;) {
        this.skip();
        if (!this.next || this.takes(/\)/uy)) break;
        const from = this.at;
        const name = this.takes(/([\p{L}_][\p{L}\p{N}_-]*|"(?:\\.|[^"\\])*")\s*:\s*/uy)?.[1]?.replace(/^"|"$/gu, '');
        let said = this.value(true);
        // A value can go on over several lines in here.
        for (;;) {
          this.skip();
          if (!this.takes(/\+(?!=)/uy)) break;
          this.skip();
          said = this.sum(said, this.single());
        }
        if (name) args.named.set(name, said);
        else if (isCall(said) && said.name === '..') { const [all] = said.args.rest; if (Array.isArray(all)) args.rest.push(...all); else if (all instanceof Map) for (const [key, one] of all) args.named.set(key, one); } else args.rest.push(said);
        // What is not understood is passed over, to the next one.
        while (this.next && !/[,)]/u.test(this.next)) { if (/[([{]/u.test(this.next)) this.at = this.closing() + 1; else if (!this.takes(/"(?:\\.|[^"\\])*"/uy)) this.at += 1; }
        this.takes(/,/uy);
        if (this.at === from) this.at += 1;
      }
    }
    while (this.next === '[') args.rest.push(this.first(false));
    return args;
  }

  /** A function that was made in the text. */
  private follow(func: Func, { rest, named }: Args): Value {
    const names = new Map<string, Value>([...func.usual, ...named]);
    let at = 0;
    for (const name of func.names) {
      if (name.startsWith('..')) { const keep = func.names.length - 1 - func.names.indexOf(name); names.set(name.slice(2) || '_', rest.slice(at, rest.length - keep)); at = Math.max(at, rest.length - keep); } else names.set(name, rest[at++] ?? null);
    }
    return this.inside(func.body, names, func.folder);
  }

  // --- What a function comes to -----------------------------------------------------

  private textOf(value: Value | undefined): string {
    if (typeof value === 'string') return safe(value);
    return this.shown(value ?? null).md;
  }
  /** As it stands on the page. */
  private shown(value: Value): Words {
    if (isWords(value)) return value;
    if (typeof value === 'string') return line(safe(value).replaceAll('\n', '\\\n'));
    if (Array.isArray(value)) return this.together(value);
    if (isRaw(value)) return /^-?[\d.]+$/u.test(value.raw) ? line(value.raw) : nothing;
    return nothing;
  }
  private together(all: Value[]): Words {
    const said = all.map((one) => this.shown(one)).filter(({ md }) => md);
    if (!said.some(({ apart }) => apart)) return line(said.map(({ md }) => md).join(''));
    let md = '';
    let before = false;
    for (const one of said) { md += (md && (one.apart || before) ? '\n\n' : '') + one.md; before = one.apart; }
    return block(md);
  }

  private call(name: string, args: Args): Value {
    const { rest, named } = args;
    const last = this.shown(rest.findLast((one) => isWords(one) || typeof one === 'string') ?? named.get('body') ?? null);
    const around = AROUND[name];
    if (around) {
      // Of several paragraphs each is a part by itself.
      const said = last.md.split(/\n{2,}/u).map((one) => (one.trim() && !/^(?:\$\$|```|!\[|\||>|:::|#)/u.test(one) ? one.replace(/^(\s*)([\s\S]*?)(\s*)$/u, (_, a: string, words: string, b: string) => `${a}${around[0]}${words}${around[1]}${b}`) : one)).join('\n\n');
      return { md: said, apart: last.apart };
    }
    switch (name) {
      case 'text': {
        const size = [named.get('size'), ...rest].flatMap((one) => (isRaw(one) ? /^([\d.]+)(pt|em)$/u.exec(one.raw) ?? [] : []));
        const large = size.length ? Number(size[1]) >= (size[2] === 'pt' ? 14 : 1.35) : false;
        if (large && !last.apart) this.told.large ||= last.md;
        const weight = named.get('weight');
        const isBold = !large && (weight === 'bold' || weight === 'black' || (isRaw(weight) && Number(weight.raw) >= 600));
        return named.get('style') === 'italic' ? this.call('emph', { rest: [last], named: new Map() }) : isBold ? this.call('strong', { rest: [last], named: new Map() }) : last;
      }
      case 'link': {
        const [to, said] = rest;
        const words = said === undefined ? '' : oneLine(this.shown(said).md);
        // What stands for a place by its number follows it from here on.
        if (isRaw(to)) return line(words && !A_NUMBER.test(plain(words)) ? words : `${NAME}${to.raw.slice(1, -1)}${words && ` ${plain(words)}`}${END}`);
        const address = typeof to === 'string' ? to : '';
        const picture = isWords(said) && said.apart && said.md.startsWith('![');
        if (picture) return { md: said.md, apart: true };
        return line(words ? `[${words}](<${address}>)` : /^https?:/u.test(address) ? address : `[${safe(address.replace(/^\w+:/u, ''))}](<${address}>)`);
      }
      case 'image': {
        const src = typeof rest[0] === 'string' ? rest[0] : '';
        const alt = named.get('alt');
        return src ? block(`![${typeof alt === 'string' ? safe(alt).replace(/\s+/gu, ' ') : ''}](</${joinPath(this.folder, src)}>)`) : nothing;
      }
      case 'cover': { const said = this.call('image', args) as Words; this.told.cover = said.md; return said; }
      case 'figure': return this.figure(args);
      case 'table': return block(this.table(args));
      case 'grid': case 'stack': return this.apart(rest.filter((one) => !isRaw(one)));
      case 'table.cell': case 'grid.cell': return last;
      case 'table.header': case 'table.footer': case 'grid.header': return { name, args };
      case 'footnote': {
        if (isRaw(rest[0])) { const known = this.told.noted.get(rest[0].raw.slice(1, -1)); return known ? line(`[^${known}]`) : nothing; }
        this.told.notes.push(last.md.trim().replace(/\n+/gu, ' '));
        const name = this.takes(/\s*<([\p{L}\p{N}_:.-]+)>/uy)?.[1];
        if (name) this.told.noted.set(name, this.told.notes.length);
        return line(`[^${this.told.notes.length}]`);
      }
      case 'quote': {
        const from = this.shown(named.get('attribution') ?? null).md.trim();
        return named.get('block') === true ? block(quotedBy(`${last.md.trim()}${from ? `\n\n— ${from}` : ''}`)) : line(`“${last.md.trim()}”${from ? ` (${from})` : ''}`);
      }
      case 'align': {
        const side = rest.map((one) => (isRaw(one) ? /^(?:center|right|end)\b/u.exec(one.raw)?.[0] : undefined)).find(Boolean);
        if (!last.md.trim()) return nothing;
        // A picture or a formula is in the middle by itself.
        return side && !/^(?:!\[|\$\$|\||```|:::)/u.test(last.md) ? block(`:::${side === 'center' ? 'center' : 'right'}\n${last.md.trim()}\n:::`) : { ...last, apart: true };
      }
      case 'block': case 'rect': case 'box': case 'card': {
        const fill = named.get('fill');
        const coloured = fill !== undefined && fill !== null && !(typeof fill === 'string' && /^#f{3,6}$/iu.test(fill)) && !(isRaw(fill) && fill.raw === 'white');
        return coloured && name !== 'box' && last.md.trim() && !/^(?:!\[|\||```|:::)/u.test(last.md) ? block(last.md.trim().replace(/^(?:(\p{RGI_Emoji})\s+)?/v, (_, sign?: string) => `:::callout${sign ? ` ${sign}` : ''}\n`) + '\n:::') : name === 'box' ? last : { ...last, apart: true };
      }
      case 'task': return block(`- [${named.get('done') === true ? 'x' : ' '}] ${last.md.trim().replace(/\n(?=.)/gu, '\n  ')}`);
      case 'work': return block(last.md);
      case 'heading': {
        const level = named.get('level') ?? named.get('depth');
        return last.md.trim() ? block(`${'#'.repeat(isRaw(level) ? Math.min(6, Number(level.raw) || 1) : 1)} ${oneLine(last.md)}`) : nothing;
      }
      case 'list': case 'enum': return block(rest.filter((one) => !isRaw(one)).map((one, index) => { const sign = name === 'list' ? '- ' : `${index + 1}. `; return `${sign}${this.shown(one).md.trim().replace(/\n(?=.)/gu, `\n${' '.repeat(sign.length)}`)}`; }).join('\n'));
      case 'terms': return block(rest.map((one) => (Array.isArray(one) ? `**${this.shown(one[0] ?? null).md.trim()}**: ${this.shown(one[1] ?? null).md.trim()}` : this.shown(one).md)).join('\n\n'));
      case 'math.equation': case 'equation': {
        const tex = last.md.replace(/^\$+\s*|\s*\$+$/gu, '');
        return named.get('block') === true && tex ? block(`$$\n${tex}\n$$`) : last;
      }
      case 'raw': { const said = typeof rest[0] === 'string' ? rest[0] : ''; const lang = named.get('lang'); return named.get('block') === true ? block(fenced(said, typeof lang === 'string' ? lang : '')) : line(coded(said)); }
      case 'line': return block('---');
      case 'linebreak': return line('\\\n');
      case 'metadata': return rest[0] instanceof Map && this.itself(rest[0]) ? block(BEGIN) : nothing;
      case 'outline': this.told.sheet = { ...this.told.sheet, contents: true }; return nothing;
      case 'bibliography': {
        const paths = (Array.isArray(rest[0]) ? rest[0] : [rest[0]]).filter((one) => typeof one === 'string');
        const all = paths.map((path) => this.files.get(joinPath(this.folder, path))).filter((text) => text !== undefined);
        if (all.length) this.told.bib = [this.told.bib, ...all].filter(Boolean).join('\n\n');
        return all.length ? block(WORKS) : nothing;
      }
      case 'ref': case 'cite': return line(isRaw(rest[0]) ? `${NAME}${rest[0].raw.slice(1, -1)}${END}` : '');
      case 'str': case 'upper': case 'lower': case 'smallcaps': return last;
      case 'columns': case 'pad': case 'move': case 'scale': case 'rotate': case 'place': case 'par': return { ...last, apart: name !== 'par' ? last.apart : true };
      default:
        if (SILENT.has(name) || SILENT.has(name.split('.')[0]!)) return nothing;
        // Not known here: what it was given to show, in its order.
        return this.apart([...[...named].filter(([, one]) => isWords(one)).map(([, one]) => one), ...rest.filter(isWords)]);
    }
  }
  private apart(all: Value[]): Words {
    const said = all.map((one) => this.shown(one)).filter(({ md }) => md.trim());
    return said.length > 1 ? block(said.map(({ md }) => md.trim()).join('\n\n')) : said[0] ?? nothing;
  }

  private figure({ rest, named }: Args): Words {
    const caption = oneLine(this.shown(named.get('caption') ?? null).md);
    const body = this.apart(rest).md.trim();
    if (/^!\[[^\n]*\)$/u.test(body)) return block(caption ? body.replace(/\)$/u, () => ` "${plain(caption).replace(/["\\]/gu, '\\$&').replace(/\\\\(?=[\p{P}\p{S}])/gu, '\\')}")`) : body);
    const pictures = body.split('\n\n');
    if (pictures.length > 1 && pictures.every((one) => /^!\[[^\n]*\)$/u.test(one))) return block(`:::gallery\n${pictures.join('\n')}${caption ? `\n\n${caption}` : ''}\n:::`);
    if (body.startsWith('|')) return block(caption ? `${body}\n\n: ${caption}` : body);
    return block(caption ? `${body}\n\n:::center\n${caption}\n:::` : body);
  }

  private table({ rest, named }: Args): string {
    const columns = named.get('columns');
    const wide = Array.isArray(columns) ? columns.length : isRaw(columns) ? Number(columns.raw) || 1 : 1;
    const sides = named.get('align');
    const sideOf = (value: Value | undefined) => (isRaw(value) ? /center|right|left/u.exec(value.raw)?.[0] : undefined);
    const cell = (value: Value) => oneLine(this.shown(value).md.replace(/\n{2,}|\\\n/gu, '<br>')).replace(/\$\$ (.*?) \$\$/gu, '$$$1$$').replace(/(?<!\\)\$[^$]+\$/gu, (tex) => tex.replace(/\\\|/gu, '\\Vert ').replaceAll('|', '\\vert ')).replace(/(?<!\\)\|/gu, '\\|') || ' ';
    const cells = rest.flatMap((one) => (isCall(one) ? one.args.rest.map(cell) : isRaw(one) || (isWords(one) && one === nothing) ? [] : [cell(one)]));
    if (!cells.length) return '';
    const rows = Array.from({ length: Math.ceil(cells.length / wide) }, (_, index) => Array.from({ length: wide }, (__, at) => cells[index * wide + at] ?? ' '));
    const signs = Array.from({ length: wide }, (_, index) => { const side = sideOf(Array.isArray(sides) ? sides[index % sides.length] : sides); return side === 'center' ? ':---:' : side === 'right' ? '---:' : '---'; });
    return [rows[0]!, signs, ...rows.slice(1)].map((row) => `| ${row.join(' | ')} |`).join('\n');
  }
}

/** Of a list of works those that are named, when any are. */
function worksIn(bib: string, named: Set<string>): string {
  const all = bib.split(/^(?=\s*@)/mu).map((one) => one.trim()).filter((one) => /^@\w+\s*\{/u.test(one));
  const used = all.filter((one) => named.has(/^@\w+\s*\{\s*([^,\s]+)/u.exec(one)?.[1] ?? ''));
  return (used.length ? used : all).join('\n\n');
}

function readOne(path: string, files: Map<string, string>): Read | null {
  const told: Told = { title: '', about: '', abstract: '', authors: [], lang: '', sheet: {}, numbering: '', facts: [], large: '', cover: '', labels: new Map(), bib: null, notes: [], noted: new Map() };
  const folder = folderOf(path);
  let { md } = new Reader(files.get(path)!, folder, new Map(), told, files).words();
  if (!md.trim() && !told.title) return null;

  // The title: said as such, the only one of its size, or the large words at the top.
  const heads = [...md.matchAll(/^(#+) (.*)$/gmu)];
  const ones = heads.filter(([, signs]) => signs === '#');
  const alone = ones.length === 1 && heads[0] === ones[0] ? ones[0]! : null;
  const large = plain(told.large);
  const isTitle = (words: string) => words !== '' && words.toLowerCase() === told.title.toLowerCase();
  if (!told.title && large && plain(md).slice(0, 300).includes(large)) told.title = large;
  if (!told.title && alone) told.title = plain(alone[2]!);
  const isBy = (words: string) => told.authors.length > 0 && told.authors.every((name) => words.includes(name)) && words.length < told.authors.join('').length + 60;
  let shift = 1;
  const [head, own] = md.split(BEGIN) as [string, string?];
  const parts = (own === undefined ? md : [head.includes(told.cover) && told.cover, own.trim()].filter(Boolean).join('\n\n')).split('\n\n');
  const over = told.cover && parts[0]?.startsWith(told.cover.slice(0, -1)) ? /^!\[((?:\\.|[^\]\\])*)\]\(<([^>]+)>(?: "((?:\\.|[^"\\])*)")?/u.exec(parts.shift()!) : null;
  // Said once more at the top, with those who wrote it and the day under it, it would stand there twice.
  for (let index = 0; index < Math.min(parts.length, 6); index += 1) {
    const words = plain(parts[index]!.replace(/^:::\w+\n|\n:::$|^#+ /gu, ''));
    if (!isTitle(words)) {
      if (!parts[index]!.startsWith(':::') || !isTitle(plain(parts[index]!.split('\n')[1]!.replace(/\\$/u, '')))) continue;
      parts[index] = parts[index]!.replace(/^(:::\w+\n)[^\n]*\n*/u, '$1');
      const under = plain(parts[index]!.replace(/:::\w*/gu, ''));
      if (!under || isBy(under)) parts.splice(index, 1);
    } else {
      if (parts[index]!.startsWith('# ') && ones.length === 1) shift = 0;
      parts.splice(index, 1);
      const under = plain(parts[index] ?? '');
      if (isBy(under)) parts.splice(index, 1);
    }
    break;
  }
  md = parts.filter(Boolean).join('\n\n');
  if (told.abstract) md = `**${/^zh/u.test(told.lang) ? '摘要' : 'Abstract'}** ${told.abstract}\n\n${md}`;
  if (shift) md = md.replace(/^#{1,5}(?= )/gmu, '$&#');

  /** Headings that are referred to by their number. */
  const counted = new Set(told.numbering ? [...[md, ...told.notes].join('\n').matchAll(/\u0002([^\u0003 =][^\u0003 ]*)(?: ([^\u0003]*))?\u0003/gu)].flatMap(([, name, more]) => (told.labels.get(name!)?.kind === 'heading' && (!more || A_NUMBER.test(more)) ? [name!] : [])) : []);
  const named = new Set<string>();
  const inBib = (name: string) => Boolean(told.bib?.includes(`{${name},`)) || Boolean(told.bib && new RegExp(`\\{\\s*${name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\s*,`, 'u').test(told.bib));
  const settled = (text: string) => text.replace(/\u0002([^\u0003 ]*)(?: ([^\u0003]*))?\u0003/gu, (_, name: string, more?: string) => {
    if (name.startsWith('=')) return counted.has(name.slice(1)) ? ` {#${placed(name.slice(1), 'section')}}` : '';
    const known = told.labels.get(name);
    if (known?.kind === 'heading' && counted.has(name) && (!more || A_NUMBER.test(more))) return `[@${placed(name, 'section')}]`;
    if (known?.kind === 'heading') return `[${safe(more || known.words)}](#${slugify(known.words)})`;
    if (known) return `[@${known.words}]`;
    if (inBib(name)) { named.add(name); return `[@${name}]${more ? ` (${more})` : ''}`; }
    return safe(more || name);
  });
  md = settled(md);
  const notes = told.notes.map((note, index) => `[^${index + 1}]: ${settled(note)}`);
  const works = told.bib && worksIn(told.bib, named);
  const list = works ? fenced(works, 'bibtex references') : '';
  md = md.includes(WORKS) ? md.replace(WORKS, () => list).replaceAll(WORKS, '') : [md, list].filter(Boolean).join('\n\n');
  const file = path.split('/').at(-1)!.replace(/\.typ$/iu, '');
  const name = /^(?:main|index|paper|thesis)$/iu.test(file) ? folder.split('/').at(-1) || file : file;
  const title = told.title || name.replace(/[-_]+/gu, ' ');
  const setup = setUp(told.sheet, {});
  return {
    path, title, markdown: [md, ...notes].join('\n\n').replace(/\u200b/gu, '').trim(), description: told.about.slice(0, 1000), authors: [...new Set(told.authors)],
    ...(told.lang ? { lang: told.lang } : {}), ...(over ? { cover: { src: over[2]!, alt: plain(over[1]!), caption: over[3]?.replace(/\\(?=["\\])/gu, '') ?? '' } } : {}),
    ...(setup ? { setup } : {}), ...(told.numbering ? { numbering: told.numbering } : {}), ...(told.facts.length ? { facts: told.facts } : {}),
  };
}

/**
 * Every text among some files, by their paths, `.bib` among them. One that another
 * takes in, or that only holds functions, is no text by itself.
 */
export function fromTypst(given: string | Map<string, string> | Record<string, string>): Read[] {
  const files = given instanceof Map ? given : new Map(Object.entries(typeof given === 'string' ? { 'main.typ': given } : given));
  const taken = new Set<string>();
  for (const [path, text] of files) if (/\.typ$/iu.test(path)) for (const [, to] of text.matchAll(/#?(?:include|import)\s+"([^"]+\.typ)"/gu)) taken.add(joinPath(folderOf(path), to!));
  return [...files.keys()].filter((path) => /\.typ$/iu.test(path) && !taken.has(path)).flatMap((path) => readOne(path, files) ?? []);
}
