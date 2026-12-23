import type { APIRoute } from 'astro';

import { blog } from '../../blog.ts';
import { feed } from '../../feed.ts';

export const getStaticPaths = () => blog.languages.slice(1).map((lang) => ({ params: { lang } }));
export const GET: APIRoute = (context) => feed(context, context.params.lang!);
