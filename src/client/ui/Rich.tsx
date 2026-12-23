import * as React from 'react';

import { t, type Words } from '#core/shared/words.ts';

/** Words with something other than words in them: `Run {command} for another`. */
export const Rich = ({ of, with: parts }: { of: Words; with: Record<string, React.ReactNode> }) =>
  t(of).split(/\{(\w+)\}/u).map((part, index) => <React.Fragment key={index}>{index % 2 ? parts[part] : part}</React.Fragment>);
