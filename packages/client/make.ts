// What every operation answers, and the types of all of them, taken from the
// server's own code so that nobody writes them down twice. Run it with
// `bun run operations` after a change to an operation.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { API, SignatureKind, SymbolFlags, TypeFlags, type Checker, type LiteralType, type Project, type Type, type UnionType } from 'typescript/async';
import type { Node } from 'typescript/ast';
import { isObjectLiteralExpression, isPropertyAssignment, isStringLiteral } from 'typescript/ast/is';

import type { Offer } from '../core/src/server/agents.ts';
import { createApp } from '../core/src/server/app.ts';
import { OWNER } from '../core/src/server/auth.ts';
import { Backups } from '../core/src/server/backup.ts';
import { configFrom } from '../core/src/server/config.ts';
import { Folder, openDatabase } from '../core/src/server/machine.ts';
import { MAIN } from '../core/src/shared/model.ts';

const HOME = join(import.meta.dir, '../..');
/** Where operations are defined. */
const TOLD = ['agents', 'library-tools', 'block-tools', 'speech-tools', 'widget-tools'].map((name) => join(HOME, `packages/core/src/server/${name}.ts`));
/** What the shapes are called that come back again and again, and an operation that answers with each, or a list of it. */
const NAMES = {
  Post: 'list_posts posts', Issue: 'check_post issues', Release: 'retry_release', Version: 'list_versions versions', Thread: 'list_comments threads', Space: 'list_spaces spaces',
  Field: 'list_spaces spaces fields', Author: 'get_settings authors', Settings: 'get_settings', Files: 'connect_storage', Speech: 'edit_speech',
};
/** What stands beside the settings there. */
const BESIDE = ['version', 'newer_version'];

export interface Schema {
  type?: string | string[]; enum?: unknown[]; items?: Schema; description?: string;
  properties?: Record<string, Schema>; required?: string[]; additionalProperties?: Schema | boolean;
  anyOf?: Schema[]; allOf?: Schema[]; $ref?: string;
}
export interface Answers { schemas: Record<string, Schema>; answers: Record<string, Schema> }

// --- From what the code gives back to a schema -------------------------------

const { AnyOrUnknown, Undefined, Void, Null, Never, StringLiteral, NumberLiteral } = TypeFlags;
const [NOTHING, WORDS, YES_OR_NO] = [Undefined | Void, StringLiteral | NumberLiteral, TypeFlags.Boolean | TypeFlags.BooleanLiteral];
const PLAIN = TypeFlags.String | TypeFlags.Number | YES_OR_NO;
/** What it can be, one by one. */
const each = async (type: Type): Promise<readonly Type[]> => (type.flags & TypeFlags.Union && !(type.flags & YES_OR_NO) ? (type as UnionType).getTypes() : [type]);

class Reader {
  constructor(private checker: Checker) {}

  /** One schema for whatever of these it is. Of several kinds of object it says all they can have. */
  async read(types: readonly Type[]): Promise<Schema> {
    const all = (await Promise.all(types.map(each))).flat();
    const has = (flags: number) => all.some((type) => type.flags & flags);
    if (has(AnyOrUnknown)) return {};
    const words = all.filter(({ flags }) => flags & WORDS).map((type) => (type as LiteralType).value as string | number);
    const [lists, objects]: [Type[], Type[]] = [[], []];
    for (const type of all.filter(({ flags }) => !(flags & (NOTHING | Null | Never | PLAIN | WORDS)))) (await this.checker.isArrayLikeType(type) ? lists : objects).push(type);
    const type = Object.entries({
      string: has(TypeFlags.String | StringLiteral), number: has(TypeFlags.Number | NumberLiteral), boolean: has(YES_OR_NO),
      array: lists.length > 0, object: objects.length > 0, null: has(Null),
    }).flatMap(([name, is]) => (is ? [name] : []));
    return {
      ...(type.length ? { type: type.length === 1 ? type[0]! : type } : {}),
      ...(words.length && !has(PLAIN) ? { enum: [...new Set(words.sort((one, other) => (one < other ? -1 : Number(one > other)))), ...(has(Null) ? [null] : [])] } : {}),
      ...(lists.length ? { items: await this.read((await Promise.all(lists.map((list) => this.checker.getTypeArguments(list as never)))).flat()) } : {}),
      ...(objects.length ? await this.fields(objects) : {}),
    };
  }

  private async fields(objects: Type[]): Promise<Schema> {
    const found = new Map<string, { types: Type[]; always: number }>();
    const others: Type[] = [];
    for (const object of objects) {
      others.push(...(await this.checker.getIndexInfosOfType(object)).map(({ valueType }) => valueType));
      for (const property of await this.checker.getPropertiesOfType(object)) {
        const type = await this.checker.getTypeOfSymbol(property);
        const entry = found.get(property.name) ?? { types: [], always: 0 };
        found.set(property.name, entry);
        entry.types.push(type);
        if (!(property.flags & SymbolFlags.Optional) && !(await each(type)).some(({ flags }) => flags & NOTHING)) entry.always += 1;
      }
    }
    const properties = Object.fromEntries((await Promise.all([...found].map(async ([name, { types }]) => [name, await this.read(types)] as const)))
      // What is never anything but undefined does not go out.
      .filter(([name, schema]) => Object.keys(schema).length || found.get(name)!.types.some(({ flags }) => flags & AnyOrUnknown)));
    const required = [...found].filter(([name, { always }]) => name in properties && always === objects.length).map(([name]) => name);
    return {
      ...(found.size ? { properties } : {}), ...(required.length ? { required } : {}),
      ...(others.length ? { additionalProperties: await this.read(others) } : {}),
    };
  }
}

async function operationsIn({ checker, program }: Project): Promise<Record<string, Schema>> {
  const reader = new Reader(checker);
  const answers: Record<string, Schema> = {};
  for (const path of TOLD) {
    const found: [name: string, run: Node][] = [];
    const walk = (node: Node): void => {
      if (isObjectLiteralExpression(node)) {
        const of = (name: string) => node.properties.filter(isPropertyAssignment).find((property) => 'text' in property.name && property.name.text === name)?.initializer;
        const [name, run] = [of('name'), of('run')];
        if (name && run && isStringLiteral(name)) found.push([name.text, run]);
      }
      node.forEachChild(walk);
    };
    walk((await program.getSourceFile(path as never))!);
    for (const [name, run] of found) {
      const [signature] = await checker.getSignaturesOfType(await checker.getTypeAtLocation(run), SignatureKind.Call);
      const given = await checker.getReturnTypeOfSignature(signature!);
      answers[name] = await reader.read([await checker.getAwaitedType(given!) ?? given!]);
    }
  }
  return answers;
}

// --- Names for what comes back again -------------------------------------------

const same = (one: unknown, other: unknown) => Bun.deepEquals(one, other, true);
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });

function withNames(raw: Record<string, Schema>): Answers {
  const known = Object.entries(NAMES).map(([name, where]): [string, Schema] => {
    const [operation, ...fields] = where.split(' ');
    const { properties, required = [] } = fields.reduce((schema, field) => schema.properties![field]!.items!, raw[operation!]!);
    const own = (key: string) => name !== 'Settings' || !BESIDE.includes(key);
    return [name, { type: 'object', properties: Object.fromEntries(Object.entries(properties!).filter(([key]) => own(key))), required: required.filter(own) }];
  }).sort(([, a], [, b]) => Object.keys(b.properties!).length - Object.keys(a.properties!).length);
  const fold = (schema: Schema, self?: string): Schema => {
    const { type, properties, required = [], ...rest } = schema;
    if (properties) {
      const [kind, ...others] = [type].flat().filter((one) => one !== 'null');
      for (const [name, shape] of known) {
        if (name === self || kind !== 'object' || others.length || Object.keys(rest).length) continue;
        const names = Object.keys(shape.properties!);
        const has = names.every((one) => same(properties[one], shape.properties![one]) && required.includes(one) === Boolean(shape.required?.includes(one)));
        const more = Object.keys(properties).filter((one) => !names.includes(one));
        if (!has || (more.length && names.length < 4)) continue;
        const one = more.length ? { allOf: [ref(name), fold({ type: 'object', properties: Object.fromEntries(more.map((key) => [key, properties[key]!])), ...(required.some((key) => more.includes(key)) ? { required: required.filter((key) => more.includes(key)) } : {}) })] } : ref(name);
        return [type].flat().includes('null') ? { anyOf: [one, { type: 'null' }] } : one;
      }
    }
    return {
      ...schema,
      ...(schema.items ? { items: fold(schema.items) } : {}),
      ...(properties ? { properties: Object.fromEntries(Object.entries(properties).map(([key, one]) => [key, fold(one)])) } : {}),
      ...(typeof schema.additionalProperties === 'object' ? { additionalProperties: fold(schema.additionalProperties) } : {}),
    };
  };
  const byName = <Of>(entries: [string, Of][]) => Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)));
  return { schemas: byName(known.map(([name, schema]) => [name, fold(schema, name)])), answers: byName(Object.entries(raw).map(([name, schema]) => [name, fold(schema)])) };
}

export async function readAnswers(): Promise<Answers> {
  const api = new API({ cwd: HOME });
  try {
    const [project] = await (await api.createSnapshot({ openProjects: [join(HOME, 'tsconfig.json')] } as never)).getProjects();
    return withNames(await operationsIn(project!));
  } finally { await api.close(); }
}

// --- From there to the types of the client -------------------------------------

const LANGUAGES = ['en', 'zh'];

/** All there is to do, by an Inkstone that has everything switched on. */
async function offers(): Promise<Offer[]> {
  const folder = await mkdtemp(join(tmpdir(), 'inkstone-make-'));
  const db = openDatabase(':memory:');
  const app = createApp(configFrom({}, { UNSPLASH_ACCESS_KEY: 'x' }), { db, ground: new Folder(folder), backups: new Backups(db, folder), pages: { index: async () => '', file: async () => new Response() } });
  try {
    const set = (model: 'settings' | 'space', record: string, fields: object) => app.store.apply({ id: crypto.randomUUID(), model, record, op: 'update', set: { ...fields }, at: new Date().toISOString() }, OWNER);
    set('settings', 'settings', { languages: LANGUAGES, music: true, credits: true, comments: true });
    set('space', MAIN, { fields: [{ key: 'rating', label: '', type: 'number' }] });
    return app.agents.offers(app.auth.addAgent('make', 'publish')!.agent).sort((a, b) => (a.name < b.name ? -1 : 1));
  } finally {
    app.close();
    db.close();
    await rm(folder, { recursive: true });
  }
}

const about = (text: string | undefined, indent: string) => (text ? `${indent}/** ${text.replaceAll('*/', '* /')} */\n` : '');

function typeOf(schema: Schema, indent = ''): string {
  if (schema.$ref) return schema.$ref.split('/').at(-1)!;
  if (schema.anyOf) return schema.anyOf.map((one) => typeOf(one, indent)).join(' | ');
  if (schema.allOf) return schema.allOf.map((one) => typeOf(one, indent)).join(' & ');
  // Which languages there are is each library's own.
  if (schema.enum && !Bun.deepEquals(schema.enum, LANGUAGES)) return schema.enum.map((one) => (typeof one === 'string' ? `'${one}'` : String(one))).join(' | ');
  return [schema.type ?? 'unknown'].flat().map((type) => {
    if (type === 'integer') return 'number';
    if (type === 'array') { const item = typeOf(schema.items ?? {}, indent); return /[|&]/u.test(item) && !item.startsWith('{') ? `(${item})[]` : `${item}[]`; }
    if (type !== 'object') return type;
    if (!schema.properties) return `Record<string, ${typeOf(typeof schema.additionalProperties === 'object' ? schema.additionalProperties : {}, indent)}>`;
    const fields = Object.entries(schema.properties).map(([name, one]) => [one.description, `${/^\w+$/u.test(name) ? name : `'${name}'`}${schema.required?.includes(name) ? '' : '?'}: ${typeOf(one, `${indent}  `)}`] as const);
    const line = `{ ${fields.map(([, field]) => field).join('; ')} }`;
    return line.length < 120 && !line.includes('\n') && !fields.some(([said]) => said) ? line : `{\n${fields.map(([said, field]) => `${about(said, `${indent}  `)}${indent}  ${field};\n`).join('')}${indent}}`;
  }).join(' | ');
}

const HEAD = `// Written by packages/client/make.ts from the operations of the server. Do not
// change it here: \`bun run operations\` writes it again.

import type { How } from './index.ts';
`;

export async function writeTypes({ schemas, answers }: Answers): Promise<string> {
  const operations = (await offers()).map(({ name, description, schema }) => {
    const { required, properties } = schema as Schema;
    const takes = Object.keys(properties!).length ? `input${required!.length ? '' : '?'}: ${typeOf(schema as Schema, '  ')}` : 'input?: Record<string, never>';
    return `${about(description, '  ')}  ${name}(${takes}, how?: How): Promise<${typeOf(answers[name]!, '  ')}>;\n`;
  });
  const text = [HEAD, ...Object.entries(schemas).map(([name, schema]) => `export interface ${name} ${typeOf(schema)}\n`), `export interface Operations {\n${operations.join('\n')}}\n`].join('\n');
  // What only this one library has.
  return text.replaceAll(`: ${LANGUAGES.join(', ')}.`, '.').replaceAll(' rating (number).', '');
}

export const FILES = { answers: join(HOME, 'packages/core/src/server/answers.json'), types: join(import.meta.dir, 'src/operations.ts') };
export const asText = (answers: Answers) => `${JSON.stringify(answers, null, 1)}\n`;

if (import.meta.main) {
  const answers = await readAnswers();
  await Bun.write(FILES.answers, asText(answers));
  await Bun.write(FILES.types, await writeTypes(answers));
}
