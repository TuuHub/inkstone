// What a site wants to know of its posts beyond what every post has: a rating,
// a place, the name of a series. The site's space says what there is, each post
// holds its answers as text, and what goes out is what the field says it is.

import type { BlockField } from './blocks/define.ts';
import { ruleOf } from './blocks/draw.ts';
import { writeMark } from '../../../text/src/directives.ts';
import { typedOf } from './blocks/read.ts';
import type { Post, Space } from './model.ts';
import { fieldsWith } from './says.ts';
import { checkDirective } from './text/directives.ts';

export type FieldValue = string | number | boolean | string[];

export const ownKey = (key: string): `own:${string}` => `own:${key}`;
const NONE: BlockField[] = [];
/** The fields of a post in this space. What the site itself says is among them. */
export const fieldsOf = (space: Pick<Space, 'kind' | 'fields' | 'says'> | null | undefined): BlockField[] => (space?.kind === 'site' ? fieldsWith(space) : NONE);
export const answerTo = (post: Post, key: string): string => post[ownKey(key)] ?? '';

/** What a site is told: a switch always, everything else where there is an answer. */
export function fieldsFor(post: Post, fields: BlockField[]): Record<string, FieldValue> {
  const given = Object.fromEntries(fields.map(({ key, type, start }) => [key, answerTo(post, key).trim() || start || (type === 'switch' ? 'off' : '')]));
  return typedOf(fields, given) as Record<string, FieldValue>;
}

/** Why one answer will not do, or null. An empty one is for `required`. */
export function whyNotAnswer(field: BlockField, value: string): string | null {
  if (!value.trim()) return null;
  const { key } = field;
  const rule = ruleOf({ ...field, required: false });
  if (!Object.keys(rule).length) return null;
  const check = checkDirective(writeMark('field', { [key]: value.trim() }), { field: { kind: 'block', attributes: { [key]: rule } } });
  return check.status === 'bad' ? check.message.replace(key, field.label || key) : null;
}

/** An answer as it is kept, from the kind of value an agent or a file gives. */
export const asAnswer = (value: unknown): string => (value === null || value === undefined ? '' : value === true ? 'on' : value === false ? 'off' : Array.isArray(value) ? value.map(String).join(', ') : String(value));

/** One of them in a line, for agents. */
export function describeField({ key, label, type, required, options, min, max, start }: BlockField): string {
  const kind = { text: 'text', long: 'text over several lines', number: 'number', choice: `one of ${options?.join(', ')}`, switch: 'true or false', picture: 'address of a picture', link: 'address', list: 'list of words' }[type];
  const room = type !== 'number' ? '' : min !== undefined && max !== undefined ? ` from ${min} to ${max}` : min !== undefined ? ` from ${min}` : max !== undefined ? ` up to ${max}` : '';
  return `${key} (${[label && label !== key ? label : '', `${kind}${room}`, required ? 'required' : '', start ? `${start} when empty` : ''].filter(Boolean).join(', ')})`;
}
