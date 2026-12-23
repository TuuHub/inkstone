// `/widgets.js`, for a page that shows widgets and wants them to go with its
// own light and grow with what is in them. It takes one line in the page, and
// the widgets stand there without it too.

import { holdAll } from '#widgets/host.ts';

holdAll('iframe[data-widget]');
