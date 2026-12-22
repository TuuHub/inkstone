// One definition as a file, to be read, changed and sent on: what it is on top,
// then its HTML, its styles, and what a feed gets when that is something else.
//
//   ---
//   block: eatery
//   label: Restaurant
//   fields:
//     - { key: name, label: Name, type: text, required: true }
//   example: '[!eatery name="Ah Po"]'
//   ---
//
//   <b>{{name}}</b>
//
//   <style>
//   b { font-weight: 600; }
//   </style>

import { Document, isMap, isSeq, parseDocument } from 'yaml';

import { t } from '../words.ts';
import { NEW_BLOCK, troubleIn, whyNot, type BlockField, type BlockFields } from './define.ts';

/** On top of the file, in this order. The name is called `block`, which tells the file from any other. */
const TOP = ['label', 'icon', 'words', 'form', 'fields', 'line', 'frame', 'height', 'from', 'about', 'example'] as const;
const FIELD = ['key', 'label', 'type', 'required', 'options', 'min', 'max', 'start'] as const;

/** Only what it says; what was left empty is left out. */
export function writeBlock(block: BlockFields): string {
  const has = (part: keyof BlockFields) => JSON.stringify(block[part]) !== JSON.stringify(NEW_BLOCK[part]);
  const fields = block.fields.map((field) => Object.fromEntries(FIELD.filter((part) => field[part] !== undefined).map((part) => [part, field[part]])));
  const top = new Document({ block: block.name, ...Object.fromEntries(TOP.filter((part) => part === 'form' || has(part)).map((part) => [part, part === 'fields' ? fields : block[part]])) });
  // A field on a line, however much it says.
  const flat = (part: string, each: boolean) => {
    const list = top.get(part);
    if (!isSeq(list)) return;
    if (each) { for (const one of list.items) if (isMap(one)) one.flow = true; } else list.flow = true;
  };
  flat('fields', true);
  flat('words', false);
  const part = (tag: string, text: string) => (text.trim() ? `\n<${tag}>\n${text.trim()}\n</${tag}>\n` : '');
  return `---\n${top.toString({ lineWidth: 0 })}---\n${block.template.trim() ? `\n${block.template.trim()}\n` : ''}${part('style', block.css)}${part('feed', block.plain)}`;
}

export interface FileTrouble { line?: number; message: string }
/** `block` is what could be read, whole or not; null when there is nothing to go by. */
export interface BlockFile { block: BlockFields | null; trouble: FileTrouble[] }

const words = (value: unknown): string | undefined => (value === null || value === undefined ? '' : typeof value === 'object' ? undefined : String(value));
const list = (value: unknown) => (Array.isArray(value) ? value.map(words) : typeof value === 'string' ? value.split(/\s*[,，、\n]\s*/u).filter(Boolean) : value ?? []);
const field = (value: unknown): unknown => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  const { key, label, type = 'text', options, start, required, ...more } = value as Record<string, unknown>;
  const first = start === true ? 'on' : start === false ? '' : words(start);
  return { key, label: words(label) || key, type, ...(required ? { required } : {}), ...(options === undefined ? {} : { options: list(options) }), ...(first ? { start: first } : {}), ...more } as Partial<BlockField>;
};

/** What can only be words needs no quotes, whatever stands in it. */
const quoted = (front: string) => front.replace(/^((?:block|label|icon|line|frame|about|example)[ \t]*:[ \t]+)(?!["'|>])(\S.*)$(?!\n[ \t]+\S)/gmu, (_, key: string, value: string) => `${key}'${value.trimEnd().replaceAll("'", "''")}'`);

/**
 * The block in a text: a file of one, or an answer in which one stands between
 * other words. Null when there is none in it.
 */
export function readBlock(source: string): BlockFile | null {
  const text = source.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n');
  const marks = [...text.matchAll(/^---[ \t]*$/gmu)].map((match) => [match.index, match.index + match[0].length + 1] as const);
  const at = marks.findIndex(([, from], index) => marks[index + 1] && /^block[ \t]*:/mu.test(text.slice(from, marks[index + 1]![0])));
  if (at < 0) return null;
  const lineAt = (index: number) => text.slice(0, index).split('\n').length;
  const front = text.slice(marks[at]![1], marks[at + 1]![0]);
  const under = marks[at + 1]![1];
  const fence = text.slice(0, marks[at]![0]).match(/(?:^|\n)[ \t]*(`{3,}|~{3,})[^\n]*\n$/u)?.[1];
  const end = fence ? text.slice(under).search(new RegExp(`^[ \\t]*${fence}[ \\t]*$`, 'mu')) : -1;
  const body = end < 0 ? text.slice(under) : text.slice(under, under + end);

  const top = parseDocument(quoted(front), { prettyErrors: false });
  if (top.errors.length) return { block: null, trouble: [{ line: lineAt(marks[at]![1] + Math.min(top.errors[0]!.pos[0], front.trimEnd().length)), message: t('This cannot be read. Quotes around the value may help') }] };
  const said = top.toJS() as Record<string, unknown>;
  const lineOf = (key: string) => { const found = front.search(new RegExp(`^${key}[ \\t]*:`, 'mu')); return found < 0 ? undefined : lineAt(marks[at]![1] + found); };

  // Taken out so that what is left keeps its lines.
  const parts: Record<string, { text: string; line: number }> = {};
  const rest = body.replace(/<(style|feed)\b[^>]*>([\s\S]*?)(?:<\/\1\s*>|$)/giu, (whole, tag: string, inside: string, from: number) => {
    const key = tag.toLowerCase();
    parts[key] = { text: [parts[key]?.text, inside.trim()].filter(Boolean).join('\n'), line: lineAt(under + from + whole.indexOf('>') + 1 + (inside.length - inside.trimStart().length)) };
    return whole.replace(/[^\n]/gu, '');
  });
  const lines = { template: lineAt(under + rest.length - rest.trimStart().length), plain: parts.feed?.line ?? 0 };

  const { block: name, height, form, frame, fields, ...more } = said;
  // What the line says is asked for line by line.
  const own = form === 'lines' ? new Set([...(words(more.line) ?? '').matchAll(/\{([a-z][a-z0-9-]*)\}/giu)].map(([, key]) => key!.toLowerCase())) : null;
  const block = {
    ...NEW_BLOCK,
    name: words(name), form: form ?? 'mark', frame: words(frame), height: height ?? 0,
    fields: Array.isArray(fields) ? fields.map(field).filter((one) => !own?.has((one as BlockField | null)?.key ?? '')) : fields ?? [],
    label: words(more.label) || words(name), icon: words(more.icon), words: list(more.words), from: list(more.from),
    line: words(more.line), about: words(more.about)?.trim(), // It can only be one of these, whatever it was called before.
    example: words(more.example)?.trim().replace(/^\[![^\s\]]+/u, `[!${words(name)}`),
    template: rest.trim(), css: parts.style?.text ?? '', plain: parts.feed?.text ?? '',
  } as unknown as BlockFields;

  const trouble: FileTrouble[] = Object.keys(more).filter((key) => !(TOP as readonly string[]).includes(key)).map((key) => ({ line: lineOf(key), message: t('There is no “{name}” here', { name: key }) }));
  for (const part of Object.keys(NEW_BLOCK) as (keyof BlockFields)[]) {
    const why = whyNot(part, block[part]);
    if (why) trouble.push({ line: lineOf(part === 'name' ? 'block' : part), message: why });
  }
  if (trouble.length) return { block: null, trouble };
  for (const { part, line, message } of troubleIn(block)) {
    trouble.push({ line: part === 'template' || part === 'plain' ? lines[part] + (line ?? 1) - 1 : lineOf(part), message });
  }
  if (!block.template && !block.frame) trouble.push({ message: t('It needs HTML, or a frame') });
  return { block, trouble };
}

/** One that works, or nothing. */
export function takeBlock(text: string): BlockFields | null {
  const read = readBlock(text);
  return read?.block && !read.trouble.length ? read.block : null;
}
