// The few words the parts say by themselves. Whoever uses them in another language says so once, before anything is drawn.

export const words = {
  then: 'then', cancel: 'Cancel', actions: 'Actions',
  icon: 'Icon', emoji: 'Another emoji', none: 'None',
  shade: 'Shade', hue: 'Hue', hex: 'Hex', dropper: 'Pick from the screen',
  /** Of a colour, both in hundredths. */
  strength: (saturation: number, brightness: number): string => `Saturation ${saturation}, brightness ${brightness}`,
};
export const speak = (own: Partial<typeof words>): void => void Object.assign(words, own);
