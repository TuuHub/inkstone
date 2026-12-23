/** Why something did not go: what was asked for cannot be done as it was asked, is not there, or is not to be. */
export type Why = 'invalid' | 'missing' | 'refused';

/** Something an agent can put right; its message goes back as the answer. */
export class Mistake extends Error {
  constructor(message: string, readonly why: Why = 'invalid') { super(message); }
}
/** The one it is about is not there, or not for whoever asks. */
export const missing = (message: string) => new Mistake(message, 'missing');
