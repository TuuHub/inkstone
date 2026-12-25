// What somebody looks like is one address, whoever they are: a picture of their
// own, or `/face/<number>.svg` for a drawn one. An author who is a person here
// has that person's face, so nobody is asked for theirs twice.

import { isFace, newFaces } from '@bunizao/blocks/face';

import type { Author } from '../model.ts';

export const drawnAt = (face: number): string => `/face/${face}.svg`;

/** The number of a drawn face, or null for a picture. */
export function drawnIn(address: string): number | null {
  const face = /^\/face\/(\d{1,10})\.svg$/u.exec(address)?.[1];
  return face !== undefined && isFace(Number(face)) ? Number(face) : null;
}

/** For somebody new, in colours that nobody among them has yet while there are others. */
export const newLook = (others: readonly string[] = []): string => drawnAt(newFaces(1, others.flatMap((address) => drawnIn(address) ?? []))[0]!);

/** For somebody who never chose one: always the same for the same name or id. */
export function lookOf(id: string): string {
  let sum = 2166136261;
  for (const letter of id) sum = Math.imul(sum ^ letter.codePointAt(0)!, 16777619);
  return drawnAt(sum >>> 0);
}

/** `looks`: what the people here look like, by id. */
export const authorLook = ({ id, person, avatar }: Pick<Author, 'id' | 'person' | 'avatar'>, looks: Record<string, string>): string =>
  (person && looks[person]) || avatar || lookOf(id);

/** What may be somebody's face: drawn, kept here, or on the web. */
export const isLook = (value: unknown): value is string => typeof value === 'string' && value.length <= 2000
  && (drawnIn(value) !== null || /^\/media\/[a-f0-9]{32}\.\w+$/u.test(value) || (/^https?:\/\/\S+$/iu.test(value) && URL.canParse(value)));
