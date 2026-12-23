// Code in its colours: what each part of it is, worked out from the words alone.
// Nothing here needs a page, so the editor, the server and a build can all use
// it. The grammars are highlight.js's.

import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import dart from 'highlight.js/lib/languages/dart';
import diff from 'highlight.js/lib/languages/diff';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import elixir from 'highlight.js/lib/languages/elixir';
import go from 'highlight.js/lib/languages/go';
import graphql from 'highlight.js/lib/languages/graphql';
import haskell from 'highlight.js/lib/languages/haskell';
import xml from 'highlight.js/lib/languages/xml';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import latex from 'highlight.js/lib/languages/latex';
import lua from 'highlight.js/lib/languages/lua';
import makefile from 'highlight.js/lib/languages/makefile';
import markdown from 'highlight.js/lib/languages/markdown';
import nginx from 'highlight.js/lib/languages/nginx';
import objectivec from 'highlight.js/lib/languages/objectivec';
import perl from 'highlight.js/lib/languages/perl';
import php from 'highlight.js/lib/languages/php';
import powershell from 'highlight.js/lib/languages/powershell';
import python from 'highlight.js/lib/languages/python';
import r from 'highlight.js/lib/languages/r';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import scala from 'highlight.js/lib/languages/scala';
import scss from 'highlight.js/lib/languages/scss';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import yaml from 'highlight.js/lib/languages/yaml';

import { languageOf } from './languages.ts';

for (const [name, grammar] of Object.entries({ bash, c, cpp, csharp, css, dart, diff, dockerfile, elixir, go, graphql, haskell, xml, ini, java, javascript, json, kotlin, latex, lua, makefile, markdown, nginx, objectivec, perl, php, powershell, python, r, ruby, rust, scala, scss, sql, swift, typescript, yaml })) hljs.registerLanguage(name, grammar);

/** The few kinds a colour is given to. Everything else is plain. */
export type Kind = 'key' | 'text' | 'value' | 'name' | 'type' | 'mark' | 'quiet' | 'added' | 'removed';
const KINDS: Record<string, Kind> = {
  keyword: 'key', 'selector-tag': 'key', built_in: 'type', type: 'type', 'title.class': 'type', class: 'type', 'selector-class': 'type', 'selector-id': 'type', tag: 'quiet', name: 'key',
  string: 'text', regexp: 'text', char: 'text', link: 'text', quote: 'quiet', code: 'text',
  number: 'value', literal: 'value', symbol: 'value', bullet: 'value', 'variable.constant': 'value', 'variable.language': 'key',
  title: 'name', 'title.function': 'name', section: 'name',
  attr: 'mark', attribute: 'mark', property: 'mark', 'template-variable': 'mark', meta: 'quiet', comment: 'quiet', doctag: 'quiet',
  addition: 'added', deletion: 'removed',
};
/** `hljs-title function_ invoke__`: the narrower name first. */
function kindOf(classes: string): Kind | null {
  const [first = '', next = ''] = classes.split(' ');
  const name = first.replace(/^hljs-/u, '');
  return KINDS[`${name}.${next.replace(/_+$/u, '')}`] ?? KINDS[name] ?? null;
}

export interface Part { from: number; to: number; kind: Kind }
/** Longer than anybody reads, and slow to work out at every letter. */
const LIMIT = 60_000;
const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'" };

/** The parts of it that have a colour, in order and side by side. None in a language that is not known. */
export function partsOf(code: string, language: unknown): Part[] {
  const name = languageOf(language);
  if (!name || !code || code.length > LIMIT) return [];
  const parts: Part[] = [];
  const open: (Kind | null)[] = [];
  let at = 0;
  for (const [, classes, close, entity, words] of hljs.highlight(code, { language: name, ignoreIllegals: true }).value.matchAll(/<span class="([^"]*)">|(<\/span>)|(&(?:amp|lt|gt|quot|#x27);)|([^<&]+)/gu)) {
    if (classes !== undefined) open.push(kindOf(classes) ?? open.at(-1) ?? null);
    else if (close) open.pop();
    else {
      const from = at;
      at += entity ? ENTITIES[entity]!.length : words!.length;
      const kind = open.at(-1);
      const last = parts.at(-1);
      if (kind && last?.to === from && last.kind === kind) last.to = at;
      else if (kind) parts.push({ from, to: at, kind });
    }
  }
  return parts;
}

const safe = (text: string) => text.replace(/[&<>"]/gu, (one) => Object.entries(ENTITIES).find(([, plain]) => plain === one)![0]);
/** The same as markup, for a page: `<span class="ink-key">`. The text in it is safe. */
export function codeHtml(code: string, language: unknown): string {
  let html = '';
  let at = 0;
  for (const { from, to, kind } of partsOf(code, language)) {
    html += `${safe(code.slice(at, from))}<span class="ink-${kind}">${safe(code.slice(from, to))}</span>`;
    at = to;
  }
  return html + safe(code.slice(at));
}
