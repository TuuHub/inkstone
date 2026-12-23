// Texts on the server: as they are shared, and in and out of every other form.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type * as Y from 'yjs';

import { Texts as Forms } from '../../../text/src/texts.ts';
import type { SongSource } from '../../../text/src/songs.ts';
import { readShared, textIn, writeShared } from '../../../text/src/yjs.ts';
import { own } from '../shared/text/nodes.ts';

export class Texts extends Forms {
  constructor(songs: SongSource[]) { super(own(songs)); }

  /** As it is kept: its notes become links where it is shown. */
  override html = (node: ProseMirrorNode): string => super.html(node, { footnotes: false });
  /** Markdown on its own, with no text it came from. */
  piece = (markdown: string): ProseMirrorNode => this.fromMarkdown(markdown);

  fragment = (doc: Y.Doc): Y.XmlFragment => textIn(doc);
  read = (doc: Y.Doc): ProseMirrorNode => readShared(textIn(doc), this.schema);
  /** The change that turns `doc` into `node`, or null when it already is. */
  difference = (doc: Y.Doc, node: ProseMirrorNode): Uint8Array | null => writeShared(textIn(doc), node);
}
