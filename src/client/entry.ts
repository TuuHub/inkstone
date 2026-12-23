// Where the page begins. Reading the manual takes a small part of the app, and
// must not wait for the rest of it.

import './plain.ts';
import '@fontsource-variable/geist-mono/index.css';
import '@fontsource-variable/inter/index.css';
import './fonts/font-maths.css';
import '#ui/tokens.css';
import '#ui/parts.css';
import './styles.css';
import './ui/glass.css';
import './ui/pass.css';

if (/^\/docs(?:\/|$)/u.test(window.location.pathname)) void import('./reader.tsx');
else void import('./main.tsx');
