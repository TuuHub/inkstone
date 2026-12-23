// What is in a library, told in a way that an old version and this one both
// can: each fills it in with its own code, and the two are held side by side.

type Any = Record<string, any>;
export interface Said { records: Any; texts: Any; versions: Any; published: Any; trash: string[] }

/** `Y`: the copy of Yjs the app itself is built on. */
export function readAll({ store, texts }: Any, db: { query: (sql: string) => { all: () => unknown[] } }, Y: Any): Said {
  const rows = (sql: string) => db.query(sql).all() as Any[];
  const tell = (doc: unknown) => {
    const letters: string[] = [];
    const blocks: Record<string, number> = {};
    const walk = (node: Any) => {
      if (node.type === 'text') { letters.push(node.text); return; }
      blocks[node.type] = (blocks[node.type] ?? 0) + 1;
      for (const child of node.content ?? []) walk(child);
    };
    walk(texts.read(doc).toJSON());
    return { words: letters.join('|'), blocks };
  };
  const bodies = new Set(rows('SELECT body FROM bodies UNION SELECT body FROM body_updates').map(({ body }) => body as string));
  return {
    records: Object.fromEntries(['post', 'tag', 'release', 'settings', 'remark', 'space', 'block'].flatMap((model) => store.list(model).map((record: Any) => [`${model} ${record.id}`, record]))),
    texts: Object.fromEntries([...bodies].sort().map((body) => [body, tell(store.doc(body))])),
    versions: Object.fromEntries(rows('SELECT * FROM versions').map(({ id, title, at, state }) => {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, new Uint8Array(state));
      return [id, { title, at, ...tell(doc) }];
    })),
    published: Object.fromEntries(rows('SELECT post, content FROM published').map(({ post, content }) => [post, JSON.parse(content)])),
    trash: store.trash ? store.trash().map(({ id }: Any) => id).sort() : [],
  };
}
