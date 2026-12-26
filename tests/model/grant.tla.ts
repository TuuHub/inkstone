/**
 * What a program that asks to be let in is given, while the owner sends it away. tla-ts visits
 * every state there is.
 *
 * Covers: one code from one yes, asked for with the right proof or not, a token that renews and is
 * good a little longer after it did, the end of that, taking a token back, sending the agent away.
 * Bounds: one agent, one code, at most three pairs of tokens.
 * Not covered: the code of `oauth.ts`, which `grant.tear.ts` drives; which app asks and where it is
 * sent back to; the clock of a code and of the access token.
 */
let agent = false;
let code: 'none' | 'fresh' | 'spent' = 'none';
/** The first refresh token: good, good for a little longer, or no more. */
let first: 'none' | 'good' | 'grace' | 'over' = 'none';
/** How many pairs of tokens are kept. */
let kept = 0;
let fromCode = 0;
let renewedAfter = false;

export const ownerSaysYes = () => {
  if (code !== 'none') return;
  agent = true;
  code = 'fresh';
};
export const exchanges = () => {
  if (code !== 'fresh') return;
  code = 'spent';
  if (!agent) return;
  fromCode += 1;
  kept += 1;
  first = 'good';
};
export const exchangesWrongly = () => {
  if (code !== 'fresh') return;
  code = 'spent';
};
export const renews = () => {
  if (kept >= 3 || (first !== 'good' && first !== 'grace')) return;
  if (!agent) renewedAfter = true;
  first = 'grace';
  kept += 1;
};
export const graceEnds = () => {
  if (first === 'grace') first = 'over';
};
export const takesBack = () => {
  first = 'over';
};
export const sendsAway = () => {
  if (!agent) return;
  agent = false;
  first = 'none';
  kept = 0;
};

export const aCodeIsGoodOnce = () => fromCode <= 1;
export const noTokenWithoutAnAgent = () => agent || kept === 0;
export const nothingRenewsForWhoWasSentAway = () => !renewedAfter;
