// The model that translates, answers and designs: whose it is, which one, and what is known of it.

/** Whose models can be chosen by name. `custom`: any other that speaks as OpenAI does. */
export const MODEL_MAKERS = ['openai', 'anthropic', 'google', 'deepseek', 'openrouter', 'custom'] as const;
export type ModelMaker = (typeof MODEL_MAKERS)[number];

export interface ModelChoice {
  maker: ModelMaker;
  /** One for each, so that going from one to another and back loses nothing. */
  models: Record<ModelMaker, string>;
  /** Only of `custom`: what stands before `/chat/completions`. */
  address: string;
}
export const NEW_MODEL_CHOICE: ModelChoice = { maker: 'openai', models: { openai: '', anthropic: '', google: '', deepseek: '', openrouter: '', custom: '' }, address: '' };

/**
 * What went wrong when it was asked. `key`: it is not a good one. `busy`: asked too often, or nothing is left to pay with.
 * `missing`: there is no such model. `inside`: an address in the server's own network. `other`: see `said`.
 */
export interface ModelTrouble { kind: 'key' | 'busy' | 'missing' | 'unreachable' | 'inside' | 'other'; said?: string }

export interface ModelSettings {
  choice: ModelChoice;
  /** Whose keys there are. What they are, nobody is told. */
  keys: Record<ModelMaker, boolean>;
  /** Of the maker that is chosen, the newest first. Empty where nobody knows. */
  models: { id: string; name: string }[];
  /** Which one is asked: what was chosen here, else what the server was given. */
  now: { from: 'app' | 'server'; model: string } | null;
}

const MODEL_LIMIT = 200;
const ADDRESS_LIMIT = 500;

/** What was sent, or the field that is wrong. */
export function readModelChoice(input: Record<string, unknown>): { set: Partial<Omit<ModelChoice, 'models'>> & { models?: Partial<ModelChoice['models']> } } | { bad: string } {
  const set: Partial<Omit<ModelChoice, 'models'>> & { models?: Partial<ModelChoice['models']> } = {};
  if (input.maker !== undefined) {
    if (!MODEL_MAKERS.includes(input.maker as ModelMaker)) return { bad: 'maker' };
    set.maker = input.maker as ModelMaker;
  }
  if (input.address !== undefined) {
    const address = typeof input.address === 'string' ? input.address.trim().replace(/\/+$/u, '').replace(/\/chat\/completions$/u, '') : null;
    if (address === null || address.length > ADDRESS_LIMIT || (address && !(/^https?:\/\//iu.test(address) && URL.canParse(address)))) return { bad: 'address' };
    set.address = address;
  }
  if (input.models !== undefined) {
    if (!input.models || typeof input.models !== 'object') return { bad: 'models' };
    set.models = {};
    for (const [maker, model] of Object.entries(input.models)) {
      if (!MODEL_MAKERS.includes(maker as ModelMaker) || typeof model !== 'string' || model.length > MODEL_LIMIT) return { bad: 'models' };
      set.models[maker as ModelMaker] = model.trim();
    }
  }
  return { set };
}
