// What a tool for agents is made of.

import type { Ability, Permission } from './auth.ts';

export type Input = Record<string, unknown>;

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
