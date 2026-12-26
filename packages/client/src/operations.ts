// Written by packages/client/make.ts from the operations of the server. Do not
// change it here: `bun run operations` writes it again.

import type { How } from './index.ts';

export interface Author { id: string; name: string; url: string; bio: string; person?: 'owner'; avatar: string }

export interface Field {
  key: string;
  label: string;
  type: 'choice' | 'link' | 'list' | 'long' | 'number' | 'picture' | 'switch' | 'text';
  required?: boolean;
  options?: string[];
  min?: number;
  max?: number;
  start?: string;
}

export interface Files {
  here: 'disk' | 'r2';
  buckets: { id: string; address: string; prefix: string; used: boolean }[];
  files: number;
  bytes: number;
  kinds: { audio: number; image: number; other: number; video: number };
  elsewhere: number;
  moving: { done: number; of: number } | null;
  failed: number;
  takes?: {
    spaces: { space: string; files: number; bytes: number }[];
    largest_posts: { post: string; title: string; files: number; bytes: number }[];
    trash: { files: number; bytes: number };
    unused: { files: number; bytes: number };
    can_shrink: { files: number; bytes: number };
  };
  shrinking: { done: number; of: number; saved: number } | null;
  kept: string;
  bucket?: { address: string; folder: string; public: string };
}

export interface Issue { level: 'stop' | 'warn'; lang: string; message: string; field?: string }

export interface Post {
  id: string;
  title: string;
  link: string;
  space: string | null;
  tags: string[];
  lang: string;
  updated_at: string;
  open_comments: number;
  agents_changed?: { by: string; why?: string }[];
  kind: 'note' | 'post' | 'snippet' | 'template';
  stage?: 'idea' | 'ready' | 'revising' | 'writing';
  under?: string | null;
  order?: number;
  notes_under?: number;
  status?: 'archived' | 'deferred' | 'draft' | 'published';
  shared?: { url: string; comments: boolean; edit?: boolean; code?: string } | null;
  slug?: string;
  deferred?: string;
  scheduled?: { at: string; did_not_go_out?: string; waits?: string };
  visibility?: 'page' | 'public' | 'unlisted';
  featured?: boolean;
  authors?: string[];
  translations?: string[];
  translations_behind?: string[];
  translations_kept_back?: string[];
  fields?: Record<string, string | number | boolean | string[]>;
  published_at?: string | null;
  url?: string | null;
}

export interface Release {
  release: string;
  kind: 'publish' | 'unpublish';
  state: 'failed' | 'late' | 'live' | 'replaced' | 'sent';
  url: string | null;
  error: string | null;
  live_at: string | null;
}

export interface Settings {
  name: string;
  logo: string;
  logo_is_ink: boolean;
  accent: string;
  languages: string[];
  translate: boolean;
  font: 'kai' | 'mono' | 'sans' | 'serif';
  music: boolean;
  credits: boolean;
  comments: boolean;
  authors: Author[];
}

export interface Space {
  conventions?: string;
  conventions_version?: string;
  conventions_page?: string;
  address?: string;
  translation?: string;
  pages?: string;
  draft?: string;
  space: string;
  name: string;
  kind: 'notes' | 'site';
  sort: 'date' | 'hand';
  steps: boolean;
  icon: string;
  time_zone?: string;
  reader?: boolean;
  markdown?: boolean;
  draws?: string[];
  card?: string;
  card_theme?: string;
  card_over?: boolean;
  fields?: Field[];
  says_itself?: {
    address?: string;
    zone?: string;
    translation?: string;
    pages?: string;
    draft?: string;
    draws?: string[];
    fields?: Field[];
    at: string;
  };
  hook?: string | null;
  key?: boolean;
  repository?: { place: string; front: string; generator: string; address: string; branch: string } | null;
  ghost?: string | null;
  notifies?: { id: string; name: string; address: string; trouble?: string }[];
  holds: number;
  template: string;
}

export interface Speech {
  title: string;
  lang: string;
  voice: string;
  style: string;
  parts: {
    part: number;
    text: string;
    spoken?: string;
    note?: string;
    style?: string;
    skip?: boolean;
    state: 'being made' | 'changed since it was made' | 'made' | 'not made';
    seconds: number;
    audio?: string | null;
  }[];
  left: { parts: number; cost: number | null; seconds: number };
  audio?: string | null;
  seconds?: number;
  readers_have?: 'no reading' | 'not this reading yet' | 'this reading';
  trouble?: string;
}

export interface Thread {
  by: string;
  comment: string;
  post?: string;
  title?: string;
  lang: string;
  guest?: string;
  for?: string;
  at: string;
  on: string | null;
  reads_now?: string | null;
  text?: string;
  suggests?: string;
  field?: string;
  replies: {
    by: string;
    guest?: string;
    for?: string;
    at: string;
    text: string;
    name?: string;
    may?: ('delete' | 'manage' | 'publish' | 'suggest' | 'write')[];
  }[];
  closed?: string;
  name?: string;
  may?: ('delete' | 'manage' | 'publish' | 'suggest' | 'write')[];
}

export interface Version { version: number; at: string; name?: string; is_how_it_is_now?: boolean; then_changed_by?: string }

export interface Operations {
  /** Says something in the margin, to those who work on the post. Readers never see it. Either on words of the text, on the post as a whole, or in answer to a comment. */
  add_comment(input: {
    /** The post or note: its id, its slug, or its title. */
    post?: string;
    /** Which language. The post's own when left out. */
    lang?: string;
    /** The words it is about, exactly as they stand and only once in the text. The whole post when left out. */
    on?: string;
    /** Instead of post: the comment this answers. */
    reply_to?: string;
    /** A sentence or two. */
    text: string;
    /** The person it is for, by name. Everybody who works on it when left out. */
    for?: string;
  }, how?: How): Promise<{ comment: string }>;

  /** Keeps a picture, sound, film or paper (PDF, Office, EPUB, zip and the like) here and gives its address and the Markdown that puts it in a text. */
  add_file(input?: {
    /** Where to get it from. */
    url?: string;
    /** The file itself in base64, instead of url. */
    data?: string;
    /** A diagram in SVG to edit as a board: rect, ellipse or polygon boxes with text inside, marker-end arrows edge to edge; plain fills, no images or scripts. */
    svg?: string;
    /** With data: such as image/png. */
    type?: string;
    /** What a picture shows, for whoever cannot see it. */
    shows?: string;
    /** A paper's name, such as report.pdf. */
    name?: string;
  }, how?: How): Promise<{ address: string; markdown: string }>;

  /** Takes or leaves a suggestion for the owner, when they asked you to go through them. */
  answer_suggestion(input: {
    /** The id of the suggestion. */
    comment: string;
    /** true makes the change in the text, false turns it down. */
    take: boolean;
  }, how?: How): Promise<{ taken: boolean }>;

  /** Changes a diagram that somebody has edited as a board, piece by piece, and keeps the rest where they put it. Do this instead of drawing it anew. First remove, then add, then set, by the ids read_board gives. Gives a new address and its Markdown: put it in the text in place of the old one. */
  change_board(input: {
    /** The address of its picture. */
    board: string;
    /** Ids to take away, their labels with them. An arrow that joined one stays, loose: take it too if it should go. */
    remove?: string[];
    /** New things. Give each a place, or it goes to the top left corner. A shape without a size fits its words. An arrow takes from and to instead of a place. */
    add?: {
      /** What it is. */
      type: 'rectangle' | 'ellipse' | 'diamond' | 'text' | 'arrow';
      /** One of your own, so that an arrow added with it can join it. */
      id?: string;
      /** Its words: of a text, or the label of a shape or an arrow. Empty takes them away. */
      text?: string;
      /** Its left edge, as read_board counts. */
      x?: number;
      /** Its top edge. */
      y?: number;
      /** A text wraps at it. */
      width?: number;
      /** Not for a text. */
      height?: number;
      /** Line and words: #rrggbb, a name or "transparent". */
      stroke?: string;
      /** Inside: #rrggbb, a name or "transparent". */
      fill?: string;
      /** Of an arrow: the id it starts at. */
      from?: string;
      /** The id it points to. */
      to?: string;
    }[];
    /** What is different on things that are there: only what you name changes. Arrows follow what they join, so they are not moved or sized themselves. To join an arrow elsewhere, remove it and add another. */
    set?: {
      /** Of the thing. */
      id: string;
      /** Its words: of a text, or the label of a shape or an arrow. Empty takes them away. */
      text?: string;
      /** Its left edge, as read_board counts. */
      x?: number;
      /** Its top edge. */
      y?: number;
      /** A text wraps at it. */
      width?: number;
      /** Not for a text. */
      height?: number;
      /** Line and words: #rrggbb, a name or "transparent". */
      stroke?: string;
      /** Inside: #rrggbb, a name or "transparent". */
      fill?: string;
    }[];
    /** What it shows now, for whoever cannot see it. */
    shows?: string;
  }, how?: How): Promise<{ address: string; markdown: string; added: string[]; note: string }>;

  /** What stands in the way of publishing (stop) and what is worth a look (warn). */
  check_post(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
  }, how?: How): Promise<{ issues: Issue[] }>;

  /** Ties a site to its space here: the hook that is called when a post goes out or comes back in, and the key the site reads posts with. A site built from files, such as one by Hugo or Hexo, takes a repository instead: each post is then committed there as a page of Markdown. Says how it stands when nothing is given. The addresses are set with save_space. */
  connect_site(input?: {
    /** Id or name of the site's space. The first site when left out. */
    space?: string;
    /** The site's own address, such as https://example.com: it is asked what it says of itself, which then stands for all that save_space leaves empty. It says that in /.well-known/inkstone.json, a public file of JSON: posts, translations, pages, drafts, time_zone, draws, fields, all optional. The addresses begin with / and have the blanks of save_space (drafts is its draft); draws and fields are as there. Asked again after each release. Empty to go by it no longer. */
    site?: string;
    /** A deploy hook or any address that takes a POST. Empty for none. */
    hook?: string;
    /** Address of the site's repository at GitHub, Gitea or Forgejo, such as https://github.com/ada/blog, or of its Ghost. Empty to stop writing there; what is there stays. */
    repository?: string;
    /** An access token that may write there, or an Admin API key of Ghost. Can be left out to change something else about the same one. */
    repository_key?: string;
    /** The usual one of the repository when left out. */
    branch?: string;
    /** What the site is built with. Found out when left out. */
    generator?: 'hugo' | 'hexo' | 'other';
    /** Where a post goes, such as content/posts/{slug}.{lang}.md. The site's usual language does without the {lang} part. */
    place?: string;
    /** The lines on top of a page, in YAML, as the site's theme wants them. Blanks: {title} {slug} {lang} {date} {updated} {description} {excerpt} {tags} {authors} {cover} {cover_alt} {cover_caption} {share_image} {canonical} {featured} {noindex} {unlisted} {list} {comments} {words} {former}, and {fields.rating} for a field of the site's own, which goes in under its name when it is not placed. A line with nothing to say is left out. */
    front?: string;
    /** Writes every published post there. For after connecting it or changing how pages are written. */
    send_all?: boolean;
    /** An address that is told when a post is out, and unlike the hook only once readers have it: a Slack, Discord, Feishu or Lark webhook gets a line for each new post, any other a signed event for each new, changed or unpublished one. Its secret is given this once. Those there stay. */
    notify?: string;
    /** Id of one of notifies, to take it away. */
    stop_notifying?: string;
    /** Id of one of notifies: sends it a line to see whether it comes through. */
    try_notifying?: string;
    /** Makes a key and gives it, this once. The one before goes on until a day after the site first used the new one. */
    new_key?: boolean;
    /** Ends every key of the site at once: it can read nothing here until it has a new one. */
    drop_key?: boolean;
  }, how?: How): Promise<Space & { new_key?: string; reads_from: string; notify?: { id: string; secret?: string }; sent?: number }>;

  /** Where pictures, sound and film are kept: on this server, or in a bucket that speaks S3, such as Cloudflare R2. When nothing is given, says how it stands and what takes the room. A bucket is tried before it is used. Addresses in texts stay the same whatever is chosen. */
  connect_storage(input?: {
    /** Address of the S3 API, such as https://<account>.r2.cloudflarestorage.com. */
    endpoint?: string;
    /** Name of the bucket. */
    bucket?: string;
    /** Access key id. */
    key?: string;
    /** Secret access key. */
    secret?: string;
    /** Found out from the endpoint when left out. */
    region?: string;
    /** Goes before the name of each file. None when left out. */
    folder?: string;
    /** Address where anybody can read the bucket. Published posts then take their files from there. */
    public?: string;
    /** Keeps new files on this server again. */
    here?: boolean;
    /** The id of a bucket that was connected before, to put new files there again. */
    again?: string;
    /** Brings the files that lie elsewhere to where new ones go. Goes on by itself; ask again to see how far it is. */
    move?: boolean;
    /** Makes pictures that are larger than a page can show smaller. Their addresses stay. Goes on by itself. */
    shrink?: boolean;
  }, how?: How): Promise<Files>;

  /** A new draft, which nobody but the owner sees until it is published; or a new note, when space is one for notes. */
  create_post(input?: {
    /** In the given language. */
    title?: string;
    /** One or two sentences for lists and search results. */
    excerpt?: string;
    /** Only when search results should not say the title. */
    seo_title?: string;
    /** Only when search results should not say the excerpt. */
    seo_description?: string;
    /** The last part of the address, one for all languages. Words joined by hyphens. */
    slug?: string;
    /** Tag names, the main one first. New names become new tags; look at list_tags first. */
    tags?: string[];
    /** At the top of lists. */
    featured?: boolean;
    /** page: no post, such as an About, so in no list. unlisted: anyone with the address can read it, no list or search shows it. */
    visibility?: 'public' | 'page' | 'unlisted';
    /** How far along a draft is, in a space that says so. ready: only its publishing is left, or in a space for notes nothing. It asks nobody for anything; publish_post does. */
    stage?: 'idea' | 'writing' | 'revising' | 'ready';
    /** Puts a draft out of the way: a day such as 2026-05-01 on which it comes back, or "someday". Empty brings it back now. */
    deferred?: string;
    /** The cover, by its address. */
    share_image?: string;
    /** What it shows. */
    share_image_alt?: string;
    /** The line under it. May hold [links](https://…). */
    share_image_caption?: string;
    /** Comes by itself from find_photos. */
    share_image_by?: {
      /** Whose picture it is. */
      name?: string;
      /** Where they are found. */
      url?: string;
    } | null;
    /** Names from get_settings, in their order. */
    authors?: string[];
    /** The date readers see, such as 2026-05-01T09:00:00Z. The day it goes out when left alone. */
    published_at?: string;
    /** Where it is kept: id or name. Moved into a site's space a note becomes a draft. What lies under it comes along to a space sorted by hand, not by date. */
    space?: string;
    /** In a space sorted by hand: the id of its parent. Empty for the top. */
    under?: string;
    /** In a space sorted by hand: the lowest first. */
    order?: number;
    /** Title over the cover on shared links. */
    card_over?: boolean;
    /** Where it first appeared, if elsewhere. */
    canonical?: string;
    /** Ask search engines to leave it out. */
    noindex?: boolean;
    /** The languages it comes in besides its own. Writing in one adds it; one taken out keeps its text, unpublished. */
    translations?: string[];
    /** Its look on paper, facts under the title such as the course, how headings are numbered. {} tells all it takes. */
    sheet?: Record<string, unknown> | null;
    /** The template a draft follows: its id, or homework, report, meeting. Empty for none. */
    from?: string;
    /** What the site asks of its posts besides, by name. Those left out stay, an empty one is taken away. */
    fields?: Record<string, unknown>;
    /** Who may comment. */
    comments?: 'open' | 'verified' | 'closed';
    /** The AI models that helped, replacing the present list. */
    credits?: {
      /** provider/model, as models.dev names it */
      model: string;
      /** What it helped with, in a few words */
      note?: string;
    }[];
    /** The text. */
    markdown?: string;
    /** Which language. The post's own when left out. */
    lang?: string;
    /** Makes a new template or snippet. {date}, {author} and, in the title, {n} are filled in when used. */
    kept_as?: 'template' | 'snippet';
  }, how?: How): Promise<Post & { issues: Issue[] }>;

  /** Cuts a picture down to a part of it. The whole one stays as it is, so put the new address in the text in place of the old one. Say what is wanted with `shape`, or name the part itself with `left`, `top`, `width` and `height`. All of these are shares of the picture from 0 to 1, counted from its top left. */
  crop_picture(input: {
    /** Its address. */
    picture: string;
    /** Width:height, such as 1:1 or 16:9. Takes the largest such part. */
    shape?: string;
    /** With shape: what should stay in sight, from the left; 0.5 when left out. */
    focus_x?: number;
    /** The same from the top. */
    focus_y?: number;
    /** Where the part begins. */
    left?: number;
    /** Where the part begins. */
    top?: number;
    /** How wide it is. */
    width?: number;
    /** How high it is. */
    height?: number;
    /** What it shows now, for whoever cannot see it. */
    shows?: string;
  }, how?: How): Promise<{ address: string; width: number; height: number; markdown: string }>;

  /** Removes one thing, only when the owner asked for that very thing to be deleted. A post or note can be had back for 30 days with restore_post. All else is gone for good. What readers have has to be unpublished first, and a space has to be empty. */
  delete(input?: {
    /** A post or note: its id. */
    post?: string;
    /** Needed when other notes lie under it: they go too. */
    with_notes_under?: boolean;
    /** Its name, slug or id. */
    tag?: string;
    /** Its id or name. */
    space?: string;
    /** Its id. */
    comment?: string;
    /** One made here: its name. Texts that hold it keep its words. */
    block?: string;
  }, how?: How): Promise<{ deleted: boolean; can_be_restored_for_days?: number }>;

  /** Changes the text. Give edits (each find must occur exactly once in the Markdown read_post returned) or the whole markdown, with the version you made it from. To translate a post, write its other language with lang and markdown. */
  edit_post(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
    /** Which language. The post's own when left out. */
    lang?: string;
    edits?: {
      /** Exact text. */
      find: string;
      /** What takes its place. Empty deletes it. */
      replace: string;
    }[];
    /** The whole text, instead of edits. */
    markdown?: string;
    /** With markdown: the version read_post gave you, or your last edit_post. What others wrote since then stays. */
    version?: string;
    /** What for, in a few words of the owner's language. The very same for all of one matter: they see it, keep it or take it back as one. */
    why?: string;
  }, how?: How): Promise<{
    changed: boolean;
    translations?: string[];
    version?: string;
    note?: string;
    suggested?: { comment: string; was: string; becomes: string }[];
    why_suggested?: string;
    left_out?: string;
    issues: Issue[];
  }>;

  /** Says how a post is to be read out. The text stays as it is. Makes nothing and costs nothing. In spoken words, directions stand in brackets: [pause] [whisper] [sigh] [laugh]. */
  edit_speech(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
    /** Its own language when left out. */
    lang?: string;
    /** For this post. Empty for the usual one. */
    voice?: string;
    /** How to read this post, in words. Empty for the usual style. */
    style?: string;
    /** Stretches to change. */
    parts?: {
      /** Its number from read_speech. */
      part: number;
      /** Its text from there, to be sure it is still the one. */
      text?: string;
      /** What is said in place of the text. Empty for the text itself. */
      spoken?: string;
      /** How to read this stretch. */
      style?: string;
      /** Leaves it out. */
      skip?: boolean;
    }[];
  }, how?: How): Promise<Speech>;

  /** Everything you may read here as one zip: a Markdown file for each text, the pictures and sound beside them, and what Markdown cannot say as JSON. Gives an address to fetch it from. Whoever has that can, for an hour. */
  export_all(input?: Record<string, never>, how?: How): Promise<{ url: string; note: string }>;

  /** The post or note as a file, as the owner gets it from Export: a Markdown file with its fields on top, or an address for a Word document, for Typst source, or for pages that print themselves, to be kept as a PDF. */
  export_post(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
    /** Which language. The post's own when left out. */
    lang?: string;
    /** markdown when left out. */
    as?: 'markdown' | 'word' | 'pdf' | 'typst';
  }, how?: How): Promise<{ name?: string; markdown?: string; url?: string; note?: string }>;

  /** The AI models by the names that credits use. */
  find_models(input: {
    /** Maker or model. */
    query: string;
  }, how?: How): Promise<{ models: { model: string; name: string; by: string }[] }>;

  /** Searches Unsplash. Each picture comes with the Markdown that puts it in a text, credit included (keep the credit), and an address for share_image. English words find the most. */
  find_photos(input: {
    /** What it should show. */
    query: string;
    /** Which language. The post's own when left out. */
    lang?: string;
  }, how?: How): Promise<{ photos: { shows: string; by: string; size: string; share_image: string; markdown: string }[] }>;

  /** Searches Apple Music. Each song comes with the line that puts it in a text. */
  find_songs(input: {
    /** Title, artist, or both. */
    query: string;
  }, how?: How): Promise<{ songs: { title: string; artist: string; album: string; year: string; markdown: string }[] }>;

  /** A paper, book or page to cite, by its DOI, arXiv number or address: its BibTeX, for the fenced block "bibtex references" at the end of a text, and the mark that cites it. Look at what came: a page may not say who wrote it. */
  find_work(input: {
    /** A DOI such as 10.1000/182, an arXiv number such as 1706.03762, or an address. */
    at: string;
  }, how?: How): Promise<{ bibtex: string; cite: string }>;

  /** How all of this is set up: its name and mark, colours, languages, authors, and which extras are on. */
  get_settings(input?: Record<string, never>, how?: How): Promise<Settings & { version?: string; newer_version?: { version: string; url: string } }>;

  /** How to design a new kind of block and what its file looks like. Read it before the first save_block. */
  how_to_make_a_block(input?: Record<string, never>, how?: How): Promise<string>;

  /** How to write something interactive for one article: a chart, a small simulation, a drawing that moves. Read it before the first make_widget. */
  how_to_make_a_widget(input?: Record<string, never>, how?: How): Promise<string>;

  /** The blocks a text can hold besides the usual ones, with how to write each. With a name, that one as a file. */
  list_blocks(input?: {
    /** Its name. */
    block?: string;
  }, how?: How): Promise<{
    block?: string;
    made?: 'built in' | 'here';
    file?: string;
    blocks?: {
      block: string;
      label?: string;
      form?: 'lines' | 'mark' | 'quote';
      about?: string;
      example?: string;
      made: 'built in' | 'by the site' | 'here';
      how?: string;
    }[];
  }>;

  /** What the owner, others who write here and agents said in the margin and suggestions still waiting, the newest thread first. These are not the comments of readers. */
  list_comments(input?: {
    /** Only in this one: its id or its slug. Every post when left out. */
    post?: string;
    /** Only what was put to you and you have not answered. */
    for_me?: boolean;
    /** Also the ones that are done with. */
    closed?: boolean;
  }, how?: How): Promise<{ threads: Thread[] }>;

  /** Posts and notes with their fields, the last changed first. link leads to one from another text, [words](link): readers get its public address, also when that changes. */
  list_posts(input?: {
    /** Only in this one: id or name. */
    space?: string;
    /** Only those right under this one. Empty for those at the top. */
    under?: string;
    /** deferred: drafts the owner put off. archived: also notes. */
    status?: 'draft' | 'deferred' | 'published' | 'archived';
    /** Only drafts this far along. */
    stage?: 'idea' | 'writing' | 'revising' | 'ready';
    /** Templates to begin a post from, or snippets to put into one. */
    kept_as?: 'template' | 'snippet';
    /** Only what changed after this time, such as 2026-05-01T09:00:00Z. */
    changed_since?: string;
    /** Words in the title, slug or text. */
    query?: string;
    /** 50 when left out. */
    limit?: number;
  }, how?: How): Promise<{ total: number; posts: Post[] }>;

  /** Where things are kept. A site's space holds drafts and what readers have; what is in a space for notes stays here. conventions is how the owner wants things written there. */
  list_spaces(input?: Record<string, never>, how?: How): Promise<{ spaces: Space[] }>;

  /** The tags in use, with how many posts carry each. */
  list_tags(input?: Record<string, never>, how?: How): Promise<{ tags: { name: string; slug: string; image: string; posts: number }[] }>;

  /** The posts and notes that were deleted in the last 30 days, the latest first. After that they are gone for good. */
  list_trash(input?: Record<string, never>, how?: How): Promise<{
    trash: { id: string; title: string; space: string | null; deleted_by: string; deleted_at: string; notes_with_it?: number }[];
  }>;

  /** Earlier states of a text, each from just before someone changed it. */
  list_versions(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
    /** Which language. The post's own when left out. */
    lang?: string;
  }, how?: How): Promise<{
    versions: Version[];
    fields?: { at: string; changed_by: string; was: Record<string, unknown> }[];
    fields_note?: string;
    note: string;
  }>;

  /** Looks at a page and gives the Markdown of a card that links to it, with its title, a line about it and its picture. */
  make_link_card(input: {
    /** The page. */
    url: string;
  }, how?: How): Promise<{ markdown: string }>;

  /** Reads a post out: what is not made yet, or only the stretches named. This spends the owner's money, so ask before you do, with the cost from read_speech. With out, readers of a post that is published get the reading, once it is whole. Waits until it is done. */
  make_speech(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
    /** Its own language when left out. */
    lang?: string;
    /** Only these, by their numbers from read_speech. */
    parts?: number[];
    /** With parts: another reading of what is there already. */
    again?: boolean;
    /** Gives it to readers of a post that is out. Its words stay as they are. */
    out?: boolean;
  }, how?: How): Promise<Speech & { given_to_readers?: boolean }>;

  /** Turns a React component (JSX) or HTML into a widget and gives the Markdown that puts it in a text, for edit_post. It is made for one place in one text; for something with a form that is used again and again, see save_block. To change one, make it again and put the new address in its place. */
  make_widget(input: {
    /** All of the code. */
    code: string;
    /** What it is, in a few words, in the language of the text. Read out to whoever cannot see it, and the words of the link in feeds and mail. */
    title: string;
  }, how?: How): Promise<{ address: string; page: string; markdown: string; notes?: string[] }>;

  /** Gives a version a name, which keeps it for good and makes it easy to find. Without version, the text as it is now. */
  name_version(input: {
    /** From list_versions. */
    version?: number;
    /** Whose it is. Needed without version. */
    post?: string;
    /** Which language. The post's own when left out. */
    lang?: string;
    /** A few words, such as "Before the rewrite". */
    name: string;
  }, how?: How): Promise<{ version: number; name: string | null }>;

  /** An address that shows the post as readers will see it, before they can. Whoever has it can look for twelve hours. */
  preview_post(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
    /** Which language. The post's own when left out. */
    lang?: string;
  }, how?: How): Promise<{ url: string | null; note?: string }>;

  /** Puts the post, or the changes made since it went out, before readers. Without the permission for it this asks the owner instead. */
  publish_post(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
    /** Goes out by itself then, as it stands by then: a time with its offset, such as 2026-05-01T09:00:00+08:00. Empty takes that back. */
    at?: string;
    /** For a post readers have at its address already: counts it as published on its published_at, and calls no site. */
    already_out?: boolean;
    /** For the owner: what changed and why it is ready. */
    note?: string;
  }, how?: How): Promise<{
    published: boolean;
    url?: string | null;
    issues?: (Issue & { at?: { from: number; to: number } })[];
    scheduled?: string | null;
    message?: string;
    release?: string;
    not_in_it?: string;
  }>;

  /** What is on a diagram that is kept here: each thing with its id, type, words, place and size, and what an arrow goes from and to. */
  read_board(input: {
    /** The address of its picture. */
    board: string;
  }, how?: How): Promise<{
    elements?: {
      id: string;
      type: string;
      text?: string;
      x: number;
      y: number;
      width: number;
      height: number;
      from?: string;
      to?: string;
      stroke?: string;
      fill?: string;
      frame?: string;
    }[];
    note?: string;
    svg?: string;
  }>;

  /** One post or note: its fields, its text in Markdown, what leads to it, and what still stands in the way of publishing it. */
  read_post(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
    /** Which language. The post's own when left out. */
    lang?: string;
  }, how?: How): Promise<Post & {
    conventions?: string;
    conventions_version?: string;
    conventions_page?: string;
    sheet?: Record<string, unknown>;
    behind?: { title?: string; changed: string[]; taken_out?: number; moved?: boolean; what_to_do: string };
    reading: string;
    excerpt: string;
    seo_title: string;
    seo_description: string;
    credits: { model: string; note: string }[];
    from?: string;
    words: number;
    version: string;
    markdown: string;
    issues: Issue[];
    linked_from: { id: string; title: string }[];
    release?: Release | null;
    canonical?: string;
    card_over?: boolean | null;
    comments?: 'closed' | 'open' | 'verified';
    noindex?: boolean;
    share_image?: string;
    share_image_alt?: string;
    share_image_caption?: string;
  }>;

  /** How a post is read out: its stretches in order, what is said for each, which are made, and what the rest would cost in dollars. Without a post: the voice, the style and the rest of what holds for all of them. */
  read_speech(input?: {
    /** The post or note: its id, its slug, or its title. */
    post?: string;
    /** Its own language when left out. */
    lang?: string;
  }, how?: How): Promise<{
    title?: string;
    lang?: string;
    voice: string;
    style: string;
    parts?: {
      part: number;
      text: string;
      spoken?: string;
      note?: string;
      style?: string;
      skip?: boolean;
      state: 'being made' | 'changed since it was made' | 'made' | 'not made';
      seconds: number;
      audio?: string | null;
    }[];
    left?: { parts: number; cost: number | null; seconds: number };
    audio?: string | null;
    seconds?: number;
    readers_have?: 'no reading' | 'not this reading yet' | 'this reading';
    trouble?: string;
    ready?: boolean;
    service?: 'custom' | 'gemini' | 'openai';
    model?: string;
    models?: { model: string; always_the_newest?: boolean; now?: string }[];
    voices?: { voice: string; sounds: string }[];
    pronunciation?: { written: string; spoken: string }[];
    reads?: { captions: boolean; code: boolean; notes: boolean; tables: boolean; title: boolean };
    make_on_publish?: boolean;
    player?: 'site' | 'start';
    this_month?: { minutes: number; dollars: number; limit: number | null };
    tries?: { text: string; voice: string; style: string; audio: string | null }[];
  }>;

  /** The text as it stood then, in Markdown. */
  read_version(input: {
    /** From list_versions. */
    version: number;
    /** Whose it is, to be sure of it. */
    post?: string;
  }, how?: How): Promise<{ markdown: string }>;

  /** The code of a widget that stands in a text, by the address the text has for it. */
  read_widget(input: {
    /** Its src. */
    address: string;
  }, how?: How): Promise<string>;

  /** Gives the posts that are out the blocks as they are defined now, or only one of them, and tells their sites. The words stay as they went out. */
  redraw_blocks(input?: {
    /** Only this one: its name. */
    block?: string;
  }, how?: How): Promise<{ redrawn: number }>;

  /** Whether the last publish has reached readers: sent, live, late or failed. */
  release_status(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
  }, how?: How): Promise<{
    release?: string;
    kind?: 'publish' | 'unpublish';
    state: 'failed' | 'late' | 'live' | 'never published' | 'replaced' | 'sent';
    url?: string | null;
    error?: string | null;
    live_at?: string | null;
  }>;

  /** Closes a thread that is done with, or takes back a suggestion of your own. */
  resolve_comment(input: {
    /** The id of the comment that opened the thread. */
    comment: string;
    /** A last word, such as what you did. */
    text?: string;
  }, how?: How): Promise<{ closed: boolean }>;

  /** Brings back a post or note that was deleted, to where it was, with its versions, its comments and the notes that went with it. */
  restore_post(input: {
    /** Its title, or its id from list_trash. */
    post: string;
  }, how?: How): Promise<Post & { notes_with_it?: number }>;

  /** Brings a text back to an earlier version. The present state is kept as a version too. */
  restore_version(input: {
    /** From list_versions. */
    version: number;
    /** Whose it is, to be sure of it. */
    post?: string;
  }, how?: How): Promise<{ changed: boolean }>;

  /** Sends the last publish once more, after release_status said it failed or is late. What goes out is what went out then. */
  retry_release(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
  }, how?: How): Promise<Release | null>;

  /** Makes a block of the owner's own, or changes one. Readers see it finished on any site: it needs no code there. how_to_make_a_block says how to write one; list_blocks gives one that is there. A built-in one saved under its own name is replaced by yours. Posts that are out keep the look they went out with until redraw_blocks. */
  save_block(input: {
    /** The whole file of the block. */
    file: string;
    /** What it was called, when the file gives one that is there another name. */
    was?: string;
  }, how?: How): Promise<{
    stands_now?: Record<string, unknown>;
    note?: string;
    drawn?: string;
    in_feeds?: string;
    block: string;
    page: string;
    posts_with_the_old_look: number;
  }>;

  /** Opens a new space, or changes the one given. */
  save_space(input?: {
    /** The one to change: its id or name. A new one when left out. */
    space?: string;
    /** What it is called. */
    name?: string;
    /** One emoji, or empty. */
    icon?: string;
    /** site: what is in it goes out to readers once it is published. notes: it stays here. Changing it publishes nothing, and is refused while readers have something from it. The first space is always a site. */
    kind?: 'notes' | 'site';
    /** date: the latest first. hand: in an order of their own, and under one another, as in a book or a manual. What lies under another is kept while it goes by date. */
    sort?: 'date' | 'hand';
    /** Whether what is being written there says how far along it is (stage of set_post). */
    steps?: boolean;
    /** The page that says how things are to be written there, such as the tone and how tags are used: its title, slug or id. Every agent is given it before it writes there. Several spaces can have the same. The owner is asked first. Empty for none. */
    conventions_page?: string;
    /** What the owner begins there starts as this one: a template's title or id, or homework, report or meeting. Empty for a blank page. What you write there does not. */
    template?: string;
    /** For a site: where its posts end up, such as https://example.com/blog/{slug}. {year}, {month} and {day} are the day it was published. Empty for pages of this server. */
    address?: string;
    /** For a site with the day in its addresses: where that day begins and ends, such as Asia/Shanghai. Empty for UTC. */
    time_zone?: string;
    /** Whether anybody can also read the posts of a site elsewhere here, under /read. Yes when never set. */
    reader?: boolean;
    /** Whether agents get its posts as Markdown. Yes when never set. */
    markdown?: boolean;
    /** For a site: the same for a translation, with {lang} in it too. */
    translation?: string;
    /** For a site: where its pages are, those posts with visibility page, such as https://example.com/{slug}. Empty for among its posts. */
    pages?: string;
    /** For a site: its page for a post that is not out yet, such as https://example.com/draft/{key}/{lang}. */
    draft?: string;
    /** For a site: names of the blocks it draws in its own way, `cards` for galleries, link cards and the like, or `*` for all. It gets those as they were written, and every other block finished. */
    draws?: string[];
    /** The lowest stands first. */
    order?: number;
    /** For a site: what draws the picture of shared links where there is no cover: an OGIS (?date= leaves the date off), or any address with {title} in it, and {excerpt}, {site}, {author}, {tag}, {date}, {lang}, {image} or {ts}. https://og.tuuhub.com when never set. Empty for none. */
    card?: string;
    /** For a site with an OGIS: the look, one of pixel, modern, editorial, swiss, terminal, gallery, postcard, bauhaus, blueprint, oil, minimal. */
    card_theme?: string;
    /** Also over covers. */
    card_over?: boolean;
    /** For a site: what it asks of each post besides, such as a rating. The site gets the answers by their keys. Replaces the list: read it before and keep the rest. A key that changes leaves the answers given so far behind. */
    fields?: {
      /** What the site knows it by: small latin letters, digits and -. */
      key: string;
      /** What the writer sees. */
      label: string;
      /** What it takes. */
      type: 'text' | 'long' | 'number' | 'choice' | 'switch' | 'picture' | 'link' | 'list';
      /** A post cannot go out without it. */
      required?: boolean;
      /** For a choice. */
      options?: string[];
      /** For a number. */
      min?: number;
      /** For a number. */
      max?: number;
      /** What the site gets when it is empty. For a switch: on. */
      start?: string;
    }[];
  }, how?: How): Promise<Space>;

  /** Makes a tag, or changes the one given wherever it is used. */
  save_tag(input?: {
    /** The one to change: its name, slug or id. A new one when left out. */
    tag?: string;
    /** What readers see, in the given language. */
    name?: string;
    /** The first of the languages when left out. */
    lang?: string;
    /** The last part of its address. */
    slug?: string;
    /** The picture a site puts behind its name, by its address. Empty for none. It takes the permission to publish. */
    image?: string;
    /** Comes by itself from find_photos. */
    image_by?: {
      /** Whose picture it is. */
      name?: string;
      /** Where they are found. */
      url?: string;
    } | null;
  }, how?: How): Promise<{
    slug: string;
    name: string;
    image: string;
    imageBy: { name: string; url: string } | null;
    id: string;
    stands_now?: Record<string, unknown>;
    note?: string;
  }>;

  /** How often all of this is copied, and how many copies stay. Says how it stands and which copies there are: beside the library, and in a drive elsewhere when the owner has connected one. Only the owner can connect a drive, take a copy away or go back to one. */
  set_backups(input?: {
    /** A day, a week, or not at all. */
    every?: 'day' | 'week' | 'off';
    /** How many. null for all of them. */
    keep?: number | null;
    /** Sends a copy to the drive now. */
    now?: boolean;
  }, how?: How): Promise<{
    every: 'day' | 'off' | 'week';
    keep: number | null;
    copies: { name: string; bytes: number; at: string }[];
    since: number;
    restores: boolean;
    drive: {
      drive: { kind: 'dropbox' | 'google' | 'onedrive' | 's3' | 'webdav'; folder: string; at: string } | null;
      busy: { what: 'copy' | 'restore'; part: number | null } | null;
      last: string | null;
      trouble: 'busy' | 'code' | 'damaged' | 'denied' | 'found' | 'full' | 'key' | 'media' | 'none' | 'other' | 'unreachable' | null;
      copies: { id: string; at: string }[];
      keySafe: boolean;
    } | null;
  }>;

  /** Changes fields of a post or note: titles, address, tags, authors, cover, search and sharing, visibility, how far along it is, where it is kept, whether it is deferred or archived. */
  set_post(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
    /** Which language. The post's own when left out. */
    lang?: string;
    /** In the given language. */
    title?: string;
    /** One or two sentences for lists and search results. */
    excerpt?: string;
    /** Only when search results should not say the title. */
    seo_title?: string;
    /** Only when search results should not say the excerpt. */
    seo_description?: string;
    /** The last part of the address, one for all languages. Words joined by hyphens. */
    slug?: string;
    /** Tag names, the main one first. New names become new tags; look at list_tags first. */
    tags?: string[];
    /** At the top of lists. */
    featured?: boolean;
    /** page: no post, such as an About, so in no list. unlisted: anyone with the address can read it, no list or search shows it. */
    visibility?: 'public' | 'page' | 'unlisted';
    /** How far along a draft is, in a space that says so. ready: only its publishing is left, or in a space for notes nothing. It asks nobody for anything; publish_post does. */
    stage?: 'idea' | 'writing' | 'revising' | 'ready';
    /** Puts a draft out of the way: a day such as 2026-05-01 on which it comes back, or "someday". Empty brings it back now. */
    deferred?: string;
    /** The cover, by its address. */
    share_image?: string;
    /** What it shows. */
    share_image_alt?: string;
    /** The line under it. May hold [links](https://…). */
    share_image_caption?: string;
    /** Comes by itself from find_photos. */
    share_image_by?: {
      /** Whose picture it is. */
      name?: string;
      /** Where they are found. */
      url?: string;
    } | null;
    /** Names from get_settings, in their order. */
    authors?: string[];
    /** The date readers see, such as 2026-05-01T09:00:00Z. The day it goes out when left alone. */
    published_at?: string;
    /** Where it is kept: id or name. Moved into a site's space a note becomes a draft. What lies under it comes along to a space sorted by hand, not by date. */
    space?: string;
    /** In a space sorted by hand: the id of its parent. Empty for the top. */
    under?: string;
    /** In a space sorted by hand: the lowest first. */
    order?: number;
    /** Title over the cover on shared links. */
    card_over?: boolean;
    /** Where it first appeared, if elsewhere. */
    canonical?: string;
    /** Ask search engines to leave it out. */
    noindex?: boolean;
    /** The languages it comes in besides its own. Writing in one adds it; one taken out keeps its text, unpublished. */
    translations?: string[];
    /** Its look on paper, facts under the title such as the course, how headings are numbered. {} tells all it takes. */
    sheet?: Record<string, unknown> | null;
    /** The template a draft follows: its id, or homework, report, meeting. Empty for none. */
    from?: string;
    /** What the site asks of its posts besides, by name. Those left out stay, an empty one is taken away. */
    fields?: Record<string, unknown>;
    /** Who may comment. */
    comments?: 'open' | 'verified' | 'closed';
    /** The AI models that helped, replacing the present list. */
    credits?: {
      /** provider/model, as models.dev names it */
      model: string;
      /** What it helped with, in a few words */
      note?: string;
    }[];
    /** With lang: says all the original does. */
    caught_up?: boolean;
    /** With lang: not published. */
    keep_back?: boolean;
    /** Put away, or brought back. */
    archived?: boolean;
    /** What for, in a few words of the owner's language. The very same for all of one matter: they see it, keep it or take it back as one. */
    why?: string;
  }, how?: How): Promise<Post & { stands_now?: Record<string, unknown>; note?: string; issues: Issue[] }>;

  /** How the owner likes to read and write here: size and face of the text, the list, focus. Theirs alone, on every screen they use, and nothing readers see. Changes what is given, leaves the rest, and says how all of it stands. */
  set_preferences(input?: {
    /** #rrggbb, empty for plain ink, or null for the one of the library. */
    accent?: string | null;
    /** A ring over the icon in the tab. */
    tab_badge?: boolean;
    /** What is there when Inkstone is opened. */
    opens?: 'last' | 'spaces' | 'all' | 'waiting' | 'new';
    /** How the app writes days: Dec 24, 12/24 or 2026-12-24. */
    dates?: 'words' | 'figures' | 'iso';
    /** The question marks that open the manual. */
    help_buttons?: boolean;
    /** What is left out of the sidebar, all of it: waiting, drafts, deferred, published, pages, unlisted, archived, tags, trash, site, github, or the id of a space. */
    sidebar_hides?: string[];
    /** What is left out of the insert menu, all of it, such as gallery, video, h4, table, html, mark- and the name of a block, or code- and a language. Typing the name after / still finds it. */
    insert_menu_hides?: string[];
    /** Buttons over a text that are under More instead: preview, panel, find, share. */
    bar_hides?: string[];
    /** How much of each post the list says. */
    post_list?: 'full' | 'compact' | 'titles';
    /** What the owner writes in, or null for the one of the library. */
    font?: 'sans' | 'serif' | 'kai' | 'mono' | null;
    /** In px, 14 to 22. A phone may have its own. */
    text_size?: number;
    /** 1.4 to 2.2. */
    line_height?: number;
    /** How long a line is. */
    line_width?: 'narrow' | 'regular' | 'wide';
    /** Paragraphs begin two characters in. */
    indent?: boolean;
    /** A little air between Han characters and Latin letters. Nothing is put into the text. */
    space_between_scripts?: boolean;
    /** Keeps the line that is written at one height. With sentence or paragraph, all but that steps back. */
    focus?: 'off' | 'typewriter' | 'sentence' | 'paragraph';
    /** How long the text is, over it. */
    length?: boolean;
    /** Marks words the browser does not know. */
    spelling?: boolean;
    /** Straight quotes, -- and ... become what they stand for as they are typed. */
    smart_punctuation?: boolean;
    /** Full-width signs count as those of Markdown: ～～ as ~~, ￥ as $. */
    full_width_signs?: boolean;
    /** The bar over selected words, the + and the handle beside a line. Shortcuts and / work without them. */
    floating_tools?: boolean;
    /** What they are reminded of while they are away, all of it: a deferred draft on its day, comments that wait for them, agents that wait for a yes. Where reminders go is only for them to say, under Settings, Reminders. */
    reminders?: ('due' | 'comments' | 'agents')[];
    /** Keys chosen instead of the usual ones, such as {"bold": "⌘⌥B"}. null is the usual one again. The usual ones: commands ⌘K, search /, guide ?, help ⌘/, create C, side ⌘\, all G A, spaces G H, waiting G W, drafts G D, published G P, tags G T, settings G S, name R, under ⇧C, preview ⌘⇧E, publish ⌘⇧P, unpublish ⇧U, properties ⌘., history H, copy L, page V, status S, defer D, pin P, unlisted U, move M, export ⇧E, archive A, remove ⌘⌫, find ⌘F, bold ⌘B, italic ⌘I, underline ⌘U, highlight ⌘⇧H, strike ⌘⇧X, inline ⌘E, link ⌘K, comment ⌘⌥M, heading1 ⌘⌥2, heading2 ⌘⌥3, heading3 ⌘⌥4, bullets ⌘⇧8, numbers ⌘⇧9, quote ⌘⇧B, block ⌘⇧\, raise ⌥↑, lower ⌥↓, alternative ⌘⇧↵. */
    shortcuts?: Record<string, string | null>;
    /** The id of who a new post is by, or null for the first of them. */
    author?: string | null;
  }, how?: How): Promise<{
    accent: string | null;
    tab_badge: boolean;
    opens: 'all' | 'last' | 'new' | 'spaces' | 'waiting';
    dates: 'figures' | 'iso' | 'words';
    help_buttons: boolean;
    sidebar_hides: string[];
    insert_menu_hides: string[];
    bar_hides: string[];
    post_list: 'compact' | 'full' | 'titles';
    font: 'kai' | 'mono' | 'sans' | 'serif' | null;
    text_size: number;
    line_height: number;
    line_width: 'narrow' | 'regular' | 'wide';
    indent: boolean;
    space_between_scripts: boolean;
    focus: 'off' | 'paragraph' | 'sentence' | 'typewriter';
    length: boolean;
    spelling: boolean;
    smart_punctuation: boolean;
    full_width_signs: boolean;
    floating_tools: boolean;
    reminders: ('agents' | 'comments' | 'due')[];
    shortcuts: {
      all?: string | null;
      alternative?: string | null;
      archive?: string | null;
      block?: string | null;
      bold?: string | null;
      bullets?: string | null;
      commands?: string | null;
      comment?: string | null;
      copy?: string | null;
      create?: string | null;
      defer?: string | null;
      drafts?: string | null;
      export?: string | null;
      find?: string | null;
      guide?: string | null;
      heading1?: string | null;
      heading2?: string | null;
      heading3?: string | null;
      help?: string | null;
      highlight?: string | null;
      history?: string | null;
      inline?: string | null;
      italic?: string | null;
      link?: string | null;
      lower?: string | null;
      move?: string | null;
      name?: string | null;
      numbers?: string | null;
      page?: string | null;
      pin?: string | null;
      preview?: string | null;
      properties?: string | null;
      publish?: string | null;
      published?: string | null;
      quote?: string | null;
      raise?: string | null;
      remove?: string | null;
      search?: string | null;
      settings?: string | null;
      side?: string | null;
      spaces?: string | null;
      status?: string | null;
      strike?: string | null;
      tags?: string | null;
      under?: string | null;
      underline?: string | null;
      unlisted?: string | null;
      unpublish?: string | null;
      waiting?: string | null;
    };
    author: string | null;
  }>;

  /** Changes the settings given and leaves the others. */
  set_settings(input?: {
    /** What the whole of it is called. */
    name?: string;
    /** Address of the mark in the corner. Empty for the usual one. */
    logo?: string;
    /** The mark is one colour on nothing, so it takes the colour of the text. */
    logo_is_ink?: boolean;
    /** #rrggbb, or empty for plain ink. */
    accent?: string;
    /** Codes such as zh and en, the usual one first. */
    languages?: string[];
    /** Whether a new post starts out in every language. */
    translate?: boolean;
    /** Whoever posts can be by, the usual one first. Replaces the list: read it before and keep the ids. */
    authors?: {
      /** Left out for somebody new. */
      id?: string;
      /** As readers see it. */
      name: string;
      /** Their page. */
      url?: string;
      /** What they look like, everywhere: the address of a picture (add_file gives one), or /face/<number>.svg for a drawn face, any number up to 4294967295. */
      avatar?: string;
      /** A line about them. */
      bio?: string;
      /** `owner` when it is the owner, whose face it has then. Kept when left out. */
      person?: 'owner';
    }[];
    /** What texts are written in here. */
    font?: 'sans' | 'serif' | 'kai' | 'mono';
    /** Songs in texts. */
    music?: boolean;
    /** Naming the AI that helped. */
    credits?: boolean;
    /** Whether the site has comments by readers. */
    comments?: boolean;
  }, how?: How): Promise<Settings & { stands_now?: Record<string, unknown>; note?: string }>;

  /** Sets the voice, the style and the rest of how all posts are read out, or reads a line out to hear how that sounds. The service, its address and its key are the owner's to set. */
  set_speech(input?: {
    /** One of those read_speech names. */
    model?: string;
    /** One of those read_speech names. */
    voice?: string;
    /** How to read, in words: tone, pace, pauses. */
    style?: string;
    /** Words that are said otherwise than written. Replaces the list. */
    pronunciation?: {
      /** As in the text. */
      written: string;
      /** As it is said. */
      spoken: string;
    }[];
    /** What is read besides the paragraphs. */
    reads?: { title?: boolean; captions?: boolean; notes?: boolean; tables?: boolean; code?: boolean };
    /** Makes what is missing whenever a post goes out. */
    make_on_publish?: boolean;
    /** Where readers find it: at the start of the text, or wherever the site puts it. */
    player?: 'start' | 'site';
    /** A line to read out with the voice and style given, or the usual ones. Nothing is set then. It costs as much as any other. */
    try?: string;
  }, how?: How): Promise<{
    ready?: boolean;
    service?: 'custom' | 'gemini' | 'openai';
    model?: string;
    models?: { model: string; always_the_newest?: boolean; now?: string }[];
    voice?: string;
    voices?: { voice: string; sounds: string }[];
    style?: string;
    pronunciation?: { written: string; spoken: string }[];
    reads?: { captions: boolean; code: boolean; notes: boolean; tables: boolean; title: boolean };
    make_on_publish?: boolean;
    player?: 'site' | 'start';
    this_month?: { minutes: number; dollars: number; limit: number | null };
    tries?: { text: string; voice: string; style: string; audio: string | null }[];
    audio?: string | null;
  }>;

  /** Lets whoever has the link read a note, or a whole space in an order of its own, without signing in, or takes that back. The link stays the same whatever is changed about it, also when it is ended and shared again. Letting people in to write by it is for the owner alone. */
  share_note(input: {
    /** The note: its id. */
    post?: string;
    /** Instead of a note: the space, by its id or name. All that is in it, also what comes later, but no conventions. */
    space?: string;
    /** false ends it at once: whoever opens the link can only ask the owner to be let in. */
    open: boolean;
    /** Whether they may write in the margin, under a name they give. They may when left out. */
    comments?: boolean;
    /** Whether every page under it comes along, also those made later. Only the note itself when left out. */
    below?: boolean;
    /** Whether the link asks for a short access code. The answer has it: hand it over with the link. */
    code?: boolean;
    /** true gives it another link and another code. The one before leads nowhere. */
    new_link?: boolean;
  }, how?: How): Promise<{ shared: boolean; url?: string; comments?: boolean; edit?: boolean; below?: boolean; code?: string }>;

  /** Proposes changes to the text without making them. The owner sees each in place, struck out and written in, and takes or leaves it. Give edits as for edit_post, or the whole markdown as it should read: every spot that differs becomes a suggestion of its own. A new one over an old one of yours takes its place. */
  suggest_edits(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
    /** Which language. The post's own when left out. */
    lang?: string;
    edits?: {
      /** Exact text. Occurs exactly once in the Markdown read_post returned. */
      find: string;
      /** What should stand there. Empty takes it out. */
      replace: string;
      /** The reason, in a few words. Leave it out for a plain slip. */
      why?: string;
    }[];
    /** The whole text, instead of edits. */
    markdown?: string;
    /** With markdown: the version read_post gave you, or your last edit_post. What others wrote since then stays. */
    version?: string;
    /** The person it is for, by name. Everybody who works on it when left out. */
    for?: string;
  }, how?: How): Promise<{ suggested: { comment: string; was: string; becomes: string }[] }>;

  /** Takes back everything agents changed in a post since the owner last looked, and nothing the owner wrote. With by, only what that one did. With why, only what was done for that. Without post, it goes through every post, and needs by or why. */
  undo_changes(input?: {
    /** The post or note: its id, its slug, or its title. */
    post?: string;
    /** The name of one agent, yours or another. What the others changed stays. */
    by?: string;
    /** Only what was changed for this, in the words of agents_changed. */
    why?: string;
  }, how?: How): Promise<{
    note?: string;
    still_in?: { id: string; title: string }[];
    taken_back: { by: string[]; fields: string[]; texts: number; posts: { id: string; title: string }[] };
  }>;

  /** Takes a post away from readers. It is a draft again, and nothing is lost. */
  unpublish_post(input: {
    /** The post or note: its id, its slug, or its title. */
    post: string;
  }, how?: How): Promise<{ unpublished: boolean; release: string }>;

  /** Waits until there is something for you: a comment, the owner's answer to what you asked for, or how your publishing went. Call again to go on listening. */
  wait_for_comments(input?: {
    /** At most. 50 when left out: many clients give up at 60. */
    seconds?: number;
  }, how?: How): Promise<{
    threads: Thread[];
    answers?: { what: string; given: Record<string, unknown>; done: boolean; result?: unknown; message?: string }[];
    note?: string;
  }>;
}
