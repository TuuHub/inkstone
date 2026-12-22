// What a tool for agents is made of.

import type { Ability, Permission } from './auth.ts';

/** What became of a change where others had changed the same: how the fields that came out otherwise stand now. */
export interface Outcome { stands_now?: Record<string, unknown>; note?: string }
export type Input = Record<string, unknown>;

/** What became of a change. `stands_now`: the fields that came out otherwise than they were sent, because others had changed the same. */
export interface Outcome { stands_now?: Record<string, unknown>; note?: string }

export interface Tool {
  name: string;
  description: string;
  needs: Permission | Ability;
  /** Also there for one that may do this instead, which finds out inside what it gets. */
  or?: Ability;
  properties: Record<string, object>;
  required?: string[];
  /** `signal`: whoever asked has gone. */
  run: (input: Input, signal?: AbortSignal) => unknown;
  /** Answers from somewhere else, or is seen there, so it may be new each time. */
  outside?: boolean;
  /** Takes away something that is not kept anywhere else. */
  final?: boolean;
}

export const string = (description: string, more: object = {}) => ({ type: 'string', description, ...more });
export const flag = (description: string) => ({ type: 'boolean', description });
export const list = (description: string, items: object = { type: 'string' }) => ({ type: 'array', items, description });
