/** `id`: for words beside it that turn it too. */
export function Switch({ id, on, onChange, label }: { id?: string; on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button id={id} type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}><span /></button>
  );
}
