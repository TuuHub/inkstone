// What a board takes from Inkstone: the colours of code, and what of the HTML that
// strangers wrote is let through. For whatever draws one, to be brought in before it.

import { give } from '../../../board/src/given.ts';
import { safeHtml } from './blocks/safe.ts';
import { codeHtml } from './text/code.ts';

give({ code: codeHtml, html: (said) => safeHtml(said, '') });
