// Whose models can be named. Nothing is brought along with it, for a page that only lets somebody choose.

/** `custom`: any other that speaks as OpenAI does. */
export const MODEL_MAKERS = ['openai', 'anthropic', 'google', 'deepseek', 'openrouter', 'custom'] as const;
export type ModelMaker = (typeof MODEL_MAKERS)[number];
