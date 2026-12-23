import type { APIRoute } from 'astro';

import { blog } from '../blog.ts';
import { words } from '../feed.ts';

export const GET: APIRoute = () => words(blog.languages[0]!);
