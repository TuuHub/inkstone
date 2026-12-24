// What there is to say to whoever wrote a text. The words stay apart from what
// they are filled with, so that they can be said in another language.

export type Saying =
  | '{key} has no value yet' | 'Cannot read “{text}”, write name=value' | '{key} is there twice' | 'Use straight quotes: "'
  | 'Use half-width marks: [!{name} …]' | 'No {name}. Did you mean {guess}?' | 'No mark called {name}'
  | 'A quote is missing' | 'The closing ] is missing' | 'A mark needs a paragraph of its own'
  | '{name} does not know {key}' | '{name} needs {key}' | '{key} is empty' | '{key} cannot be “{value}”' | '{key} can only be {values}'
  | '{key} is too small' | '{key} is too large' | 'Keep only one of {keys}'
  | 'Note {label} is there twice' | '{mark} has no note'
  | 'A formula is empty' | 'A formula cannot be drawn' | '“{key}” is not in this text'
  | 'Not a link to one song' | 'Only links from {known} work';
/** A list stands for its entries, put together as the language does it. */
export interface Note { say: Saying; with?: Record<string, string | string[]> }

/** In English. */
export const told = ({ say, with: values = {} }: Note): string => say.replace(/\{(\w+)\}/gu, (whole, name: string) => {
  const value = values[name];
  return Array.isArray(value) ? new Intl.ListFormat('en').format(value) : value ?? whole;
});
