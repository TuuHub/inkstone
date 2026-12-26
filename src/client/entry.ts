// Where the page begins. Reading the manual takes a small part of the app, and
// must not wait for the rest of it.

import './plain.ts';
import '@fontsource-variable/geist-mono/index.css';
import '@fontsource-variable/geist-mono/wght-italic.css';
import '@fontsource-variable/inter/index.css';
import '@fontsource-variable/inter/wght-italic.css';
import './fonts/font-maths.css';
import '@bunizao/blocks/face.css';
import '#ui/style.css';
import './styles.css';
import './ui/pass.css';
import '@bunizao/blocks/hover-cover.css';
import './ui/rooms.css';
import { fitted } from '#core/shared/fitted.ts';
import { titles } from './titles.ts';

fitted();

if (/^\/docs(?:\/|$)/u.test(window.location.pathname)) void import('./reader.tsx');
else {
  void import('./main.tsx');
  // Who is not known here meets the door. Its letters come with the code, and not after it.
  if (window.location.pathname.startsWith('/n/') || !localStorage.getItem('library')) titles.load().catch(() => {});
}
