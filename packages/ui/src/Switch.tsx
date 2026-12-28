/** `id`: for words beside it that turn it too. `keepsCaret`: for one that opens a field which closes once it is left. Pressed, it would close that, and the click would open it again. */
export function Switch({ id, on, onChange, label, keepsCaret }: { id?: string; on: boolean; onChange: (on: boolean) => void; label: string; keepsCaret?: boolean }) {
  return (
    <button id={id} type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onMouseDown={keepsCaret ? (event) => event.preventDefault() : undefined} onClick={() => onChange(!on)}><span /></button>
  );
}
