// Stands where Excalidraw would load Mermaid and all that draws it (vite.config.ts).
// Nothing of the board asks for it; pasted text that looks like Mermaid stays text.

export const parseMermaidToExcalidraw = (): Promise<never> => Promise.reject(new Error('Mermaid is not here'));
