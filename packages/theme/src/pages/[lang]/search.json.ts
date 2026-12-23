import type { APIRoute } from 'astro';

import { blog } from '../../blog.ts';
import { words } from '../../feed.ts';

export const getStaticPaths = () => blog.languages.slice(1).map((lang) => ({ params: { lang } }));
export const GET: APIRoute = ({ params }) => words(params.lang!);
