// Code: its colours, the number of each line, and which language it is in.
// The grammars come with the first block there is.

import { Extension, type NodeViewProps } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import * as React from 'react';

import type { Part } from '#core/shared/text/code.ts';
import { codeInfo, withLanguage, withName } from '#text/info.ts';
import { languageOf, LANGUAGES, languageTitle } from '#core/shared/text/languages.ts';
import { CodeNode } from '#text/nodes.ts';
import { t } from '#core/shared/words.ts';
import { Button, CopyButton, Picker, Pop } from '../ui/ui.tsx';

// --- Colours --------------------------------------------------------------------------

type PartsOf = (code: string, language: unknown) => Part[];
let partsOf: PartsOf | null = null;
let coming: Promise<void> | null = null;
const views = new Set<EditorView>();
const key = new PluginKey<DecorationSet>('code');
/** Asked for once, and every text that is open then gets its colours. */
export const fetchGrammars = (): Promise<void> => {
  coming ??= import('#core/shared/text/code.ts').then((module) => {
    partsOf = module.partsOf;
    for (const view of views) view.dispatch(view.state.tr.setMeta(key, true).setMeta('addToHistory', false));
  }, () => { coming = null; });
  return coming;
};

/** A block that did not change is not read again. */
const known = new WeakMap<ProseMirrorNode, Part[]>();
const partsIn = (node: ProseMirrorNode): Part[] => {
  let parts = known.get(node);
  if (!parts) known.set(node, parts = partsOf!(node.textContent, node.attrs.language));
  return parts;
};

function colour(doc: ProseMirrorNode): DecorationSet {
  const all: Decoration[] = [];
  doc.descendants((node, at) => {
    if (node.type.name === 'codeBlock' && languageOf(node.attrs.language)) {
      if (partsOf) for (const { from, to, kind } of partsIn(node)) all.push(Decoration.inline(at + 1 + from, at + 1 + to, { class: `ink-${kind}` }));
      else void fetchGrammars();
    }
    return !node.isTextblock;
  });
  return DecorationSet.create(doc, all);
}

export const CodeColours = Extension.create({
  name: 'codeColours',
  addProseMirrorPlugins: () => [new Plugin<DecorationSet>({
    key,
    state: {
      init: (_, { doc }) => colour(doc),
      apply: (tr, before) => (tr.docChanged || tr.getMeta(key) ? colour(tr.doc) : before),
    },
    props: { decorations: (state) => key.getState(state) },
    view: (view) => { views.add(view); return { destroy: () => views.delete(view) }; },
  })],
});

// --- The block ------------------------------------------------------------------------

const PLAIN = 'plain';

/** Written where it stands. */
function FileName({ name, onDone, onLeave }: { name: string; onDone: (name: string) => void; onLeave: () => void }) {
  const [draft, setDraft] = React.useState(name);
  React.useEffect(() => setDraft(name), [name]);
  const box = React.useRef<HTMLInputElement>(null);
  const finished = React.useRef(false);
  React.useEffect(() => { if (!name) box.current?.focus(); }, []);
  return (
    <input
      ref={box}
      value={draft}
      placeholder={t('File name')}
      aria-label={t('File name')}
      spellCheck={false}
      autoCapitalize="none"
      autoComplete="off"
      onChange={(event) => setDraft(event.target.value)}
      onFocus={() => { finished.current = false; }}
      onBlur={() => { if (!finished.current) onDone(draft); }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
        event.preventDefault();
        // Said here, since leaving a field that is going away tells nobody.
        finished.current = true;
        if (event.key === 'Escape') setDraft(name);
        onDone(event.key === 'Enter' ? draft : name);
        onLeave();
      }}
    />
  );
}

function CodeView({ node, editor, extension, getPos, updateAttributes, selected }: NodeViewProps) {
  const { language, name } = codeInfo(node.attrs.language);
  const [naming, setNaming] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const code = node.textContent;
  const lines = code.split('\n').length;
  const asked = query.trim().toLowerCase();
  const found = [{ id: PLAIN, name: t('Plain text'), words: ['text', 'txt'] }, ...LANGUAGES]
    .filter(({ id, name, words }) => !asked || [id, name.toLowerCase(), ...words].some((word) => word.startsWith(asked)) || name.toLowerCase().includes(asked));
  const live = editor.isEditable;
  const said = language ? languageTitle(language) : t('Plain text');
  return (
    <NodeViewWrapper className="ed-code" data-selected={selected ? '' : undefined} data-lines={lines > 1 ? '' : undefined}>
      <div className="ed-code-head" contentEditable={false}>
        {live
          ? (name || naming) && <span className="ed-code-name"><FileName name={name} onDone={(said) => { setNaming(false); if (said.trim() !== name) updateAttributes({ language: withName(node.attrs.language, said) }); }} onLeave={() => { const at = getPos(); editor.commands.focus(at === undefined ? null : at + 1); }} /></span>
          : name && <span className="ed-code-name">{name}</span>}
        {live
          ? (
            <Pop label={t('Language@code')} className="hang-picker" placement="bottom-start" onOpen={() => setQuery('')} button={(props) => <button type="button" className="ed-code-kind" onMouseDown={(event) => event.preventDefault()} {...props}>{said}</button>}>
              {(close) => (
                <Picker
                  choices={found.map(({ id, name }) => ({ id, label: name, checked: id === PLAIN ? !language : id === language || (languageOf(id) === languageOf(language) && languageTitle(language) === name) }))}
                  query={query}
                  onQuery={setQuery}
                  placeholder={t('Language@code')}
                  onPick={(id) => { const language = id === PLAIN ? null : id; (extension.options as CodeOptions).onLanguage(language); updateAttributes({ language: withLanguage(node.attrs.language, language) }); close(); editor.commands.focus(); }}
                />
              )}
            </Pop>
          )
          : <span className="ed-code-kind">{said}</span>}
        {live && !name && !naming && <Button className="ed-code-add" icon="file" label={t('File name')} onMouseDown={(event) => event.preventDefault()} onClick={() => setNaming(true)} />}
        <CopyButton label={t('Copy')} onMouseDown={(event) => event.preventDefault()} text={code} />
      </div>
      {lines > 1 && <div className="ed-code-lines" contentEditable={false} aria-hidden="true">{Array.from({ length: lines }, (_, index) => index + 1).join('\n')}</div>}
      <pre spellCheck={false}><NodeViewContent<'code'> as="code" /></pre>
    </NodeViewWrapper>
  );
}

interface CodeOptions {
  /** The languages for blocks that are something of their own, which show as that. Their source stays bare. */
  isOwn: (language: unknown) => boolean;
  /** Somebody chose one. */
  onLanguage: (language: string | null) => void;
}
export const Code = CodeNode.extend<CodeOptions>({
  addOptions() { return { ...this.parent?.(), isOwn: () => false, onLanguage: () => undefined } as never; },
  addNodeView() {
    const { isOwn } = this.options;
    const drawn = ReactNodeViewRenderer(CodeView, {
      update: ({ newNode, updateProps }) => { if (isOwn(newNode.attrs.language)) return false; updateProps(); return true; },
    });
    return (props) => {
      if (!isOwn(props.node.attrs.language)) return drawn(props);
      const dom = document.createElement('pre');
      const contentDOM = dom.appendChild(document.createElement('code'));
      return { dom, contentDOM, update: (node: ProseMirrorNode) => node.type.name === 'codeBlock' && isOwn(node.attrs.language) } as never;
    };
  },
});
