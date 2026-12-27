import type { Mistakes } from '../models.ts';

const MODEL = 'editor-html.fuzz.ts';
const EDITOR = 'src/client/editor';

export default {
  mistakes: [
    // HTML that came with a text is shown as it came.
    { model: MODEL, file: `${EDITOR}/HtmlBlock.tsx`, right: 'React.useMemo(() => cleanHtml(source), [source]);', wrong: 'React.useMemo(() => source, [source]);', finds: 'nothing-runs-in-the-app' },
    // It is only looked at whether anything would be left to see, in a box that is in no page.
    { model: MODEL, file: `${EDITOR}/Pieces.ts`, right: 'box.innerHTML = cleanHtml(String(node.attrs.html));', wrong: 'box.innerHTML = String(node.attrs.html);', finds: 'nothing-runs-in-the-app' },
    // What a quote holds goes into the drawing as it is.
    { model: MODEL, file: `${EDITOR}/Pieces.ts`, right: 'clean: (html) => cleanHtml(html, true) });', wrong: 'clean: (html) => html });', finds: 'nothing-runs-in-the-app' },
    // A formula that cannot be drawn is shown as it was written.
    { model: MODEL, file: `${EDITOR}/maths.ts`, right: 'else dom.innerHTML = display ?', wrong: 'else if (wrong) dom.innerHTML = tex;\n    else dom.innerHTML = display ?', finds: 'nothing-runs-in-the-app' },
    // The frame for a site's markup may run scripts, and it is let in from here.
    { model: MODEL, file: `${EDITOR}/piece.ts`, right: "frame.setAttribute('sandbox', 'allow-same-origin');", wrong: "frame.setAttribute('sandbox', 'allow-same-origin allow-scripts');", finds: 'a-frame-is-shut-in' },
    // A site answers with an address of the app's own, and its page shares the writer's session.
    { model: MODEL, file: `${EDITOR}/piece.ts`, right: 'if (!address || address.origin === location.origin) return;', wrong: 'if (!address) return;', finds: 'a-frame-is-shut-in' },
    // A block a stranger defined frames a page of the app's own.
    { model: MODEL, file: `${EDITOR}/stage.ts`, right: "if (!isElsewhere(frame.getAttribute('src'))) frame.remove();", wrong: "if (!frame.getAttribute('src')) frame.remove();", finds: 'a-frame-is-shut-in' },
  ],
} satisfies Mistakes;
