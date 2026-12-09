import { useRef } from 'react'
import { applyBrandColor, persistBrandColor, readBrandColor } from '../brandTheme'

/** Leaf control: paints CSS vars directly while dragging so the tree does not re-render. */
export default function BrandColorPicker({ className = '' }) {
  const inputRef = useRef(null)

  return (
    <label
      className={`relative grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full border border-[var(--pos-border,#d9e4f5)] bg-white/80 shadow-sm ${className}`.trim()}
      title="Theme color"
      aria-label="Theme color"
    >
      <span
        className="pointer-events-none h-5 w-5 rounded-full ring-1 ring-black/10"
        style={{ background: 'var(--brand)' }}
      />
      <input
        ref={inputRef}
        type="color"
        defaultValue={readBrandColor()}
        onInput={(event) => applyBrandColor(event.target.value)}
        onChange={(event) => persistBrandColor(event.target.value)}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </label>
  )
}
