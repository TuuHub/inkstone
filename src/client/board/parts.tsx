// What the bars over a board are made of: the parts of Astryx, with the signs of
// the interface in them.

import { IconButton, type IconButtonProps } from '@astryxdesign/core/IconButton';
import { ToggleButton } from '@astryxdesign/core/ToggleButton';
import * as React from 'react';

import { Icon, type IconName } from '../ui/ui.tsx';

/** A button that is a sign alone. `pressed`: for one that is on or off. The rest is what opens something from it (`Pop`). */
export function Tool({ icon, label, pressed, disabled, onClick, ...rest }: {
  icon: IconName;
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
} & Omit<IconButtonProps, 'icon' | 'label' | 'onClick'>) {
  const drawn = <Icon name={icon} />;
  if (pressed !== undefined) return <ToggleButton isIconOnly size="sm" icon={drawn} label={label} tooltip={label} isPressed={pressed} {...(onClick ? { onPressedChange: (_on: boolean, event: React.MouseEvent<HTMLButtonElement>) => onClick(event) } : {})} />;
  return <IconButton variant="ghost" size="sm" icon={drawn} label={label} tooltip={label} isDisabled={Boolean(disabled)} {...(onClick ? { onClick } : {})} {...rest} />;
}
