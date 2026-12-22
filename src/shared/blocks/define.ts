// A block is something of its own in a text: a restaurant, a film, a chat. It is
// written as plain text, which is all that is kept, and its definition says how
// that text is read and what readers see. The ones built in are definitions
// like any other.

import { t } from '../words.ts';
import { readTemplate, namesIn, TemplateError } from './template.ts';

export const FIELD_TYPES = ['text', 'long', 'number', 'choice', 'switch', 'picture', 'link', 'list'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface BlockField {
  /** What it is called in the text and in the template. */
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
  min?: number;
  max?: number;
  /** What it is when nothing was filled in. */
  start?: string;
}

export const BLOCK_FORMS = [
  /** `[!name key=value]`, alone in a paragraph. */
  'mark',
  /** A code block in a language of that name, one thing a line. */
  'lines',
  /** A quote that begins with `[!name] Title`, around any other text. */
  'quote',
] as const;
export type BlockForm = (typeof BLOCK_FORMS)[number];

export interface BlockFields {
  name: string;
  label: string;
  /** An emoji, or nothing for the usual mark. */
  icon: string;
  /** More to find it by in the insert menu. */
  words: string[];
  form: BlockForm;
  fields: BlockField[];
  /** How one line of `lines` reads: `{who}: {text}`. */
  line: string;
  /** HTML with blanks; see template.ts. */
  template: string;
  css: string;
  /** Shows a page of somebody's instead of the template: `https://example.com/embed/{id}`. */
  frame: string;
  /** Of the frame, in pixels. 0: as high as a film is at that width. */
  height: number;
  /** For feeds and mail, where there are no styles. Made from the template when empty. */
  plain: string;
  /** Addresses it stands for: `https://example.com/watch?v={id}`. */
  from: string[];
  /** When to use it and how, for agents. */
  about: string;
  /** One as it stands in a text. */
  example: string;
}

export const NEW_BLOCK: BlockFields = {
  name: '', label: '', icon: '', words: [], form: 'mark', fields: [], line: '', template: '', css: '', frame: '', height: 0, plain: '', from: [], about: '', example: '',
};

export const BLOCK_NAME = /^[a-z][a-z0-9-]{0,30}$/u;
export const FIELD_KEY = /^[a-z][a-z0-9-]{0,30}$/u;
/** What the template finds there besides the fields. */
export const GIVEN: Record<BlockForm, string[]> = { mark: [], lines: ['lines'], quote: ['title', 'content', 'by'] };
export const FRAME = /^https:\/\/[^\s{}/?#]+(?:[/?#]\S*)?$/u;

const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;
const isList = (value: unknown, most: number, max: number): value is string[] => Array.isArray(value) && value.length <= most && value.every((one) => isText(one, max));

function isField(value: unknown): value is BlockField {
  if (typeof value !== 'object' || value === null) return false;
  const { key, label, type, required, options, min, max, start, ...more } = value as BlockField;
  return isText(key, 31) && FIELD_KEY.test(key) && isText(label, 80) && FIELD_TYPES.includes(type) && (required === undefined || typeof required === 'boolean')
    && (options === undefined || isList(options, 50, 80)) && [min, max].every((one) => one === undefined || Number.isFinite(one)) && (start === undefined || isText(start, 2000)) && !Object.keys(more).length;
}

/** What each part of a definition may be. Whether it works is for `troubleIn`. */
export const BLOCK_CHECKS: Record<keyof BlockFields, (value: unknown) => boolean> = {
  name: (value) => isText(value, 31) && BLOCK_NAME.test(value),
  label: (value) => isText(value, 80),
  icon: (value) => isText(value, 16),
  words: (value) => isList(value, 40, 40),
  form: (value) => BLOCK_FORMS.includes(value as BlockForm),
  fields: (value) => Array.isArray(value) && value.length <= 40 && value.every(isField) && new Set(value.map(({ key }) => key)).size === value.length,
  line: (value) => isText(value, 200),
  template: (value) => isText(value, 40_000),
  css: (value) => isText(value, 40_000),
  frame: (value) => value === '' || (isText(value, 1000) && FRAME.test(value)),
  height: (value) => typeof value === 'number' && value >= 0 && value <= 4000,
  plain: (value) => isText(value, 20_000),
  from: (value) => isList(value, 20, 500) && value.every((one) => /^https?:\/\/[^\s{}/?#]+\S*$/u.test(one)),
  about: (value) => isText(value, 2000),
  example: (value) => isText(value, 10_000),
};

export interface BlockTrouble { part: 'template' | 'plain' | 'frame' | 'line'; line?: number; message: string }

/** What in a definition will not come out as it was meant. */
export function troubleIn(block: BlockFields): BlockTrouble[] {
  const found: BlockTrouble[] = [];
  const known = new Set([...block.fields.map(({ key }) => key), ...GIVEN[block.form]]);
  for (const part of ['template', 'plain'] as const) {
    if (!block[part]) continue;
    try {
      readTemplate(block[part]);
      for (const name of namesIn(block[part])) if (!known.has(name) && block.name !== 'music') found.push({ part, message: t('There is no {name} to fill in', { name: `{{${name}}}` }) });
    } catch (error) {
      if (!(error instanceof TemplateError)) throw error;
      found.push({ part, line: error.line, message: error.message });
    }
  }
  for (const [, name] of block.frame.matchAll(/\{([^}]*)\}/gu)) if (!known.has(name!)) found.push({ part: 'frame', message: t('There is no {name} to fill in', { name: `{${name}}` }) });
  if (block.form === 'lines' && block.line && !/\{[a-z][a-z0-9-]*\}/iu.test(block.line)) found.push({ part: 'line', message: t('A line needs a blank, such as {example}', { example: '{text}' }) });
  return found;
}
