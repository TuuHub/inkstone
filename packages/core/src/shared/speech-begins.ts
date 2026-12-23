/** The letters a stretch begins with, by which a page finds where it stands. */
export const beginningOf = (source: string): string => source.replace(/\[\^[^\]]+\]/gu, '').replace(/\s+/gu, '').slice(0, 24);
