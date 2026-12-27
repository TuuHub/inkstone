/** Where a text stops being for everybody, as Ghost writes it. */
export const PAYWALL_SIGN = '<!--members-only-->';
/** The same as it comes from Ghost, and from WordPress with Jetpack. */
export const PAYWALL_MARK = /<!--\s*(?:members-only\s*|wp:jetpack\/paywall\b[^<>]*)-->/iu;
export const isPaywallSign = (text: string): boolean => new RegExp(`^\\s*${PAYWALL_MARK.source}\\s*$`, 'iu').test(text);
