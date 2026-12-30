import * as React from 'react';

import { Button, type IconName } from '../ui/ui.tsx';

/** A button in a bar over a board: a sign alone. `pressed`: for one that is on or off. The rest is what opens something from it (`Pop`). */
export const Tool = ({ pressed, ...rest }: { icon: IconName; label: string; pressed?: boolean } & React.ComponentProps<typeof Button>) => <Button {...(pressed === undefined ? {} : { 'aria-pressed': pressed })} {...rest} />;
