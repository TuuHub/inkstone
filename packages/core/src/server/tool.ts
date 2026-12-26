// What a tool for agents is made of.

import type { Ability, Permission } from './auth.ts';
import type { Why } from './mistake.ts';

export type Input = Record<string, unknown>;

/** What became of a change. `stands_now`: the fields that came out otherwise than they were sent, because others had changed the same. */
export interface Outcome { stands_now?: Record<string, unknown>; note?: string }

export interface Tool {
  name: string;
  description: string;
  needs: Permission | Ability;
  properties: Record<string, object>;
  required?: string[];
  /** `signal`: whoever asked has gone. */
  run: (input: Input, signal?: AbortSignal) => unknown;
  /** Puts it to the owner in a way of its own, where the agent may only ask. */
  ask?: (input: Input) => unknown;
  /** Whether this once the owner is asked in any case, also where the agent may do it. */
  first?: (input: Input) => boolean;
  /** Answers from somewhere else, or is seen there, so it may be new each time. */
  outside?: boolean;
  /** Takes away something that is not kept anywhere else. */
  final?: boolean;
}

/** How it went with something that was asked for by its name. `waits`: for the owner's word. */
export type Done = { value: unknown; waits?: boolean } | { wrong: string; why: Why | 'unknown' | 'may' | 'failed' };

export const string = (description: string, more: object = {}) => ({ type: 'string', description, ...more });
export const flag = (description: string) => ({ type: 'boolean', description });
export const number = (description: string) => ({ type: 'number', description });
/** Whose a picture is. */
export const BY = { type: ['object', 'null'], properties: { name: string('Whose picture it is.'), url: string('Where they are found.') }, description: 'Comes by itself from find_photos.' };
export const list = (description: string, items: object = { type: 'string' }) => ({ type: 'array', items, description });
