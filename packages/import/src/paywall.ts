// Where a post elsewhere stops being for everybody.

import { PAYWALL_MARK, PAYWALL_SIGN } from '../../text/src/paywall-sign.ts';

const ALL = new RegExp(PAYWALL_MARK.source, 'giu');

/** One that only some could read says where that begins, and is theirs from the start when it does not. In one for everybody the sign meant nothing. */
export const withPaywall = (html: string, isGated: boolean): string => (!isGated ? html.replace(ALL, '') : PAYWALL_MARK.test(html) ? html : `${PAYWALL_SIGN}${html}`);
