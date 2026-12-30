// The few words the parts say by themselves. Whoever uses them in another language says so once, before anything is drawn.

export const words = {
  /** For dates, and what a week begins with. */
  locale: 'en',
  then: 'then', cancel: 'Cancel', actions: 'Actions', known: 'I know this cannot be undone',
  copied: 'Copied', failed: 'Failed, try again',
  icon: 'Icon', emoji: 'Other emoji', none: 'None',
  time: 'Time', hour: 'Hour', minute: 'Minute', before: 'Earlier', after: 'Later',
  shade: 'Shade', hue: 'Hue', hex: 'Hex', dropper: 'Pick from the screen',
  /** Of a colour, both in hundredths. */
  strength: (saturation: number, brightness: number): string => `Saturation ${saturation}, brightness ${brightness}`,
};
export const speak = (own: Partial<typeof words>): void => void Object.assign(words, own);
