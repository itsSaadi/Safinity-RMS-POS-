import { useEffect, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'

export default function QuantityStepper({ qty, onChange, onRemove, locked = false }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(String(qty))
  const inputRef = useRef(null)

  useEffect(() => {
    if (!editing) setDraft(String(qty))
  }, [qty, editing])

  useEffect(() => {
    if (editing) inputRef.current?.select()
  }, [editing])

  const commit = () => {
    setEditing(false)
    const next = Math.floor(Number(draft))
    if (!Number.isFinite(next) || next <= 0) {
      onRemove?.()
      return
    }
    if (next !== qty) onChange(next)
  }

  return (
    <div className="flex items-center gap-1">
      {!locked ? (
        <button
          type="button"
          aria-label="Remove one"
          onClick={() => (qty <= 1 ? onRemove() : onChange(qty - 1))}
          className="grid h-7 w-7 place-items-center rounded-md border border-[var(--pos-border)] bg-white text-[var(--pos-danger)] active:bg-red-50"
        >
          <Trash2 size={12} />
        </button>
      ) : (
        <span className="grid h-7 w-7 place-items-center rounded-md border border-[var(--pos-border)] bg-[#f8fafc] text-[10px] font-bold text-[var(--pos-muted)]" title="Original item">
          ·
        </span>
      )}
      {editing && !locked ? (
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          aria-label="Quantity"
          value={draft}
          onChange={(event) => setDraft(event.target.value.replace(/\D/g, '').slice(0, 4))}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit()
            }
            if (event.key === 'Escape') {
              setDraft(String(qty))
              setEditing(false)
            }
          }}
          className="h-7 w-10 rounded-md border border-[var(--pos-accent)] bg-white text-center text-xs font-semibold tabular-nums outline-none"
        />
      ) : (
        <button
          type="button"
          aria-label="Edit quantity"
          disabled={locked}
          onClick={() => {
            if (locked) return
            setDraft(String(qty))
            setEditing(true)
          }}
          className="min-w-[1.25rem] px-0.5 text-center text-xs font-semibold tabular-nums text-[var(--pos-text)] disabled:opacity-60"
        >
          {qty}
        </button>
      )}
      <button
        type="button"
        aria-label="Add one"
        onClick={() => onChange(qty + 1)}
        className="grid h-7 w-7 place-items-center rounded-md border border-[var(--pos-border)] bg-white text-[var(--pos-text)] active:bg-[#eef3fb]"
      >
        <Plus size={12} />
      </button>
    </div>
  )
}
