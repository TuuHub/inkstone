import type { APIRoute } from 'astro';

import { blog } from '../blog.ts';
import { feed } from '../feed.ts';

export const GET: APIRoute = (context) => feed(context, blog.languages[0]!);
