// How to write what. A list to look through, and a model to ask when there is
// one. Whatever is found goes into the text with a press.

import * as React from 'react';

import { t, type Words } from '#core/shared/words.ts';
import { api, type AnswerPart } from './api.ts';
import { openText } from './editor/here.ts';
import { matchItems } from './editor/matches.ts';
import type { SlashItem } from './editor/Slash.tsx';
import { Icon, type IconName } from '#ui/icons.tsx';
import { useWorld } from './library.tsx';
import { KEYS } from './shortcuts.ts';
import { Button, composing, Dialog, isKeys, Keys, say, useMore } from './ui/ui.tsx';

/** `how`: what is written, or the keys for it as they are now. */
interface Entry { id: string; label: string; how: string | (() => string); words: string[]; icon: React.ReactNode; item?: SlashItem }

const typed = (id: string, label: Words, how: Entry['how'], words: string, icon: IconName | string): Entry => ({
  id, label: t(label), how, words: words.split(' '), icon: icon.length < 3 ? <span className="glyph" aria-hidden="true">{icon}</span> : <Icon name={icon as IconName} />,
});

/** What is written in a line and not picked from the menu. */
const TYPED: Entry[] = [
  typed('bold', 'Bold', '**…**', 'bold strong jiacu cuti 粗体', 'B'),
  typed('italic', 'Italic', '*…*', 'italic emphasis xieti', 'I'),
  typed('underline', 'Underline', () => KEYS.underline, 'underline xiahuaxian', 'U'),
  typed('highlight', 'Highlight', '==…==', 'highlight mark gaoliang', 'highlighter'),
  typed('strike', 'Strikethrough', '~~…~~', 'strike delete shanchuxian', 'S'),
  typed('inline', 'Inline code', '`…`', 'code daima', 'code'),
  typed('link', 'Link', () => KEYS.link, 'link url lianjie 网址', 'link'),
  typed('lead', 'Link to a post', '@ [[', 'post link wiki lianjie wenzhang shuanglian 双链 文章', 'posts'),
  typed('cite', 'Refer to a work, figure or formula', '@', 'cite reference figure equation yinyong wenxian 引用 文献 参考', 'works'),
  typed('comment', 'Comment@margin', () => KEYS.comment, 'comment note pizhu', 'comment'),
  typed('move', 'Move block', () => `${KEYS.raise} ${KEYS.lower}`, 'move block yidong 上移 下移', 'grip'),
  typed('source', 'Markdown source', () => KEYS.source, 'markdown source raw yuanma 源码', 'code'),
  typed('preview', 'Preview', () => KEYS.preview, 'preview yulan', 'eye'),
  typed('publish', 'Publish', () => KEYS.publish, 'publish fabu', 'upload'),
];

export function Help({ onClose }: { onClose: () => void }) {
  const { library } = useWorld();
  const here = React.useRef(openText()).current;
  const [query, setQuery] = React.useState('');
  const [active, setActive] = React.useState(0);
  const [answer, setAnswer] = React.useState<{ asked: string; parts: AnswerPart[] | null } | null>(null);
  const list = React.useRef<HTMLUListElement>(null);
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => input.current?.focus(), []);

  const items = here?.items().filter(({ id }) => id !== 'help') ?? [];
  const blocks: Entry[] = items.map((item) => ({ id: item.id, label: item.label, how: item.hint ?? `/${item.words[0]}`, words: item.words, icon: item.icon, item }));
  const words = query.trim();
  useMore(list, answer === null);
  const found = matchItems([...TYPED, ...blocks] as unknown as SlashItem[], words) as unknown as Entry[];
  const asks = library.asks && words.length > 1;
  const count = found.length + (asks ? 1 : 0);
  // A question in words is for the model; a name that is known here is not.
  const at = Math.min(active, count - 1);
  React.useEffect(() => setActive(0), [query]);
  React.useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at]);

  const insert = (work: () => void) => { onClose(); window.setTimeout(() => { here?.editor.view.focus(); work(); }, 0); };
  const pick = (entry: Entry) => {
    if (!here || !entry.item) return;
    const { item } = entry;
    insert(() => item.run(here.editor));
  };
  const ask = () => {
    const { editor, lang } = here ?? {};
    const block = editor && editor.state.selection.$from.depth > 0 ? editor.state.selection.$from.node(1) : null;
    const problem = editor?.view.dom.querySelector('.ed-lint')?.getAttribute('data-issue') ?? undefined;
    setAnswer({ asked: words, parts: null });
    api.ask(words, { around: block?.textBetween(0, block.content.size, '\n', '\ufffc') || undefined, problem, lang }).then(
      (parts) => setAnswer((now) => (now?.asked === words ? { asked: words, parts } : now)),
      () => { setAnswer(null); say(t('No answer, try again'), { bad: true }); },
    );
  };
  const take = (nodes: object[]) => insert(() => {
    const { editor } = here!;
    const { $from } = editor.state.selection;
    const blank = $from.depth === 1 && $from.parent.isTextblock && !$from.parent.content.size;
    const end = $from.depth ? $from.after(1) : editor.state.selection.to;
    editor.chain().insertContentAt(blank ? { from: $from.before(1), to: end } : end, nodes).scrollIntoView().run();
  });

  return (
    <Dialog label={t('Writing help')} className="dialog-command dialog-help" onClose={onClose}>
      <div className="picker">
        <input
          ref={input}
          value={query}
          placeholder={library.asks ? t('Search or ask') : t('Search')}
          aria-label={t('Search')}
          spellCheck={false}
          autoComplete="off" data-1p-ignore=""
          onChange={(event) => { setQuery(event.target.value); setAnswer(null); }}
          onKeyDown={(event) => {
            if (composing(event)) return;
            if (event.key === 'ArrowDown') setActive((at + 1) % (count || 1));
            else if (event.key === 'ArrowUp') setActive((at - 1 + count) % (count || 1));
            else if (event.key === 'Enter') { if (found[at]) pick(found[at]); else if (asks) ask(); } else return;
            event.preventDefault();
          }}
        />
        {answer ? (
          <div className="answer" aria-live="polite">
            <p className="answer-asked">{answer.asked}</p>
            {!answer.parts && <i className="spinner" />}
            {answer.parts?.map((part, index) => ('said' in part
              ? <p key={index}>{part.said}</p>
              : (
                <div key={index} className="answer-text">
                  <pre>{part.markdown}</pre>
                  <div>
                    <Button icon="copy" label={t('Copy')} onClick={() => void navigator.clipboard.writeText(part.markdown).then(() => say(t('Copied')))} />
                    {here && <Button kind="plain" onClick={() => take(part.nodes)}>{t('Insert')}</Button>}
                  </div>
                </div>
              )))}
          </div>
        ) : (
          <ul ref={list} role="listbox" aria-label={t('Writing help')}>
            {found.map((entry, index) => (
              <li key={entry.id} role="option" aria-selected={index === at} className="row" onPointerMove={() => setActive(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => pick(entry)}>
                {entry.icon}
                <span className="row-label">{entry.label}</span>
                {typeof entry.how === 'function' ? <span className="help-keys">{entry.how().split(' ').map((how) => <Keys key={how} of={how} />)}</span> : isKeys(entry.how) ? <Keys of={entry.how} /> : <code>{entry.how}</code>}
              </li>
            ))}
            {asks && (
              <li role="option" aria-selected={at === found.length} className="row" onPointerMove={() => setActive(found.length)} onMouseDown={(event) => event.preventDefault()} onClick={ask}>
                <Icon name="bot" /><span className="row-label">{t('Ask: {question}', { question: words })}</span>
              </li>
            )}
            {!count && <li className="picker-note">{t('No results')}</li>}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
