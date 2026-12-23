// The blocks a post is made of here: those of the package, and widgets.

import type { Extensions } from '@tiptap/core';

import { postNodes, type PostOptions } from '../../../../text/src/nodes.ts';
import type { SongSource } from '../../../../text/src/songs.ts';
import { withName, withoutName } from '../attachments.ts';
import { WidgetNode } from './widgets.ts';

export const FILES = { link: withName, source: withoutName };
/** What is said of a post here and nowhere else. */
export const own = (songs: SongSource[]): PostOptions => ({ songs, files: FILES, more: [WidgetNode] });
export const bareNodes = (songs: SongSource[]): Extensions => postNodes(own(songs));
