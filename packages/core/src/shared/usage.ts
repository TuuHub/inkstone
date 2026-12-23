// What takes the room, as the settings show it.

export type Kind = 'image' | 'video' | 'audio' | 'other';
export interface Sum { files: number; bytes: number }
export interface PostUse extends Sum {
  id: string;
  kinds: Partial<Record<Kind, number>>;
  /** How much of it is only in what the post was before. */
  past: number;
}
export interface Use {
  /** The largest first, and so are the posts in each. A file that two posts share counts in both, and once in their space. */
  spaces: (Sum & { id: string; posts: PostUse[] })[];
  /** Only in what was deleted and can be had back. */
  trash: Sum;
  /** Icons, faces, blocks, code and trial readings. */
  rest: Sum;
  unused: Sum;
  /** What could be done about it. */
  advice: {
    /** Pictures that can be made smaller. */
    pictures: Sum;
    /** Those of the unused that can be taken away: they have been here long enough. */
    unused: Sum;
    large: { post: string; kind: Kind; bytes: number }[];
  };
}
