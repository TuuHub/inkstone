// Whether an answer is what the OpenAPI document says it is: what is missing,
// of another kind, or not spoken of there at all.

import type { Schema } from '../packages/client/make.ts';

const kindOf = (value: unknown) => (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value);

export function misfits(value: unknown, schema: Schema, schemas: Record<string, Schema>, at = ''): string[] {
  const whole = (one: Schema): Schema => (one.$ref ? whole(schemas[one.$ref.split('/').at(-1)!]!)
    : one.allOf ? one.allOf.map(whole).reduce((all, part) => ({ ...all, ...part, properties: { ...all.properties, ...part.properties }, required: [...all.required ?? [], ...part.required ?? []] })) : one);
  const { type, enum: words, anyOf, items, properties, required = [], additionalProperties } = whole(schema);
  if (anyOf) return anyOf.map((one) => misfits(value, one, schemas, at)).sort((a, b) => a.length - b.length)[0]!;
  if (type === undefined) return [];
  if (![type].flat().includes(kindOf(value))) return [`${at} is ${kindOf(value)}, not ${[type].flat().join(' or ')}`];
  if (words && !words.includes(value)) return [`${at} is ${JSON.stringify(value)}, not one of ${words.join(', ')}`];
  if (Array.isArray(value)) return value.flatMap((one, index) => misfits(one, items ?? {}, schemas, `${at}[${index}]`));
  if (kindOf(value) !== 'object') return [];
  const fields = value as Record<string, unknown>;
  return [
    ...required.filter((name) => !(name in fields)).map((name) => `${at}.${name} is missing`),
    ...Object.entries(fields).flatMap(([name, one]) => {
      const said = properties?.[name] ?? additionalProperties;
      return typeof said === 'object' ? misfits(one, said, schemas, `${at}.${name}`) : [`${at}.${name} is not spoken of`];
    }),
  ];
}
