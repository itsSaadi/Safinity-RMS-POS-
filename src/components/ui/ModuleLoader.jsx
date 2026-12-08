const sizes = {
  sm: { ring: 'h-5 w-5 border-[2px]', wrap: 'gap-2', pad: 'py-4' },
  md: { ring: 'h-9 w-9 border-[2.5px]', wrap: 'gap-3', pad: 'py-10' },
  lg: { ring: 'h-12 w-12 border-[3px]', wrap: 'gap-3.5', pad: 'py-16' },
}

const tones = {
  accent: 'border-[var(--pos-accent,#f97316)] border-t-transparent',
  orange: 'border-orange-500 border-t-transparent',
  slate: 'border-[#94a3b8] border-t-transparent',
  ink: 'border-[#0f172a] border-t-transparent',
  white: 'border-white border-t-transparent',
}

function Spinner({ size = 'md', tone = 'accent', className = '' }) {
  const ring = sizes[size]?.ring || sizes.md.ring
  const color = tones[tone] || tones.accent
  return (
    <span
      className={`inline-block shrink-0 animate-spin rounded-full ${ring} ${color} ${className}`}
      aria-hidden="true"
    />
  )
}

/** Compact spinner for buttons / toolbar chips (no loading text). */
export function BusySpinner({ tone = 'white', className = '' }) {
  return <Spinner size="sm" tone={tone} className={className} />
}

/**
 * Module / panel loading state — visual spinner instead of "Loading…" copy.
 * @param {'block'|'inline'|'panel'} variant
 */
export default function ModuleLoader({
  variant = 'block',
  size = 'md',
  tone = 'accent',
  label = 'Loading',
  className = '',
  bordered = false,
}) {
  const pad = sizes[size]?.pad || sizes.md.pad
  const wrap = sizes[size]?.wrap || sizes.md.wrap

  if (variant === 'inline') {
    return (
      <span
        role="status"
        aria-live="polite"
        aria-label={label}
        className={`inline-flex items-center justify-center ${className}`}
      >
        <Spinner size="sm" tone={tone === 'accent' ? 'slate' : tone} />
        <span className="sr-only">{label}</span>
      </span>
    )
  }

  const shell = variant === 'panel'
    ? `grid min-h-[220px] place-items-center rounded-[var(--pos-radius,1rem)] ${bordered ? 'border border-dashed border-[var(--pos-border,#e2e8f0)] bg-white/70' : ''} ${pad}`
    : `grid w-full place-items-center ${pad}`

  return (
    <div role="status" aria-live="polite" aria-label={label} className={`${shell} ${className}`}>
      <div className={`flex flex-col items-center justify-center ${wrap}`}>
        <span className="relative grid place-items-center">
          <span className="absolute inset-[-6px] rounded-full bg-orange-500/10 animate-pulse" aria-hidden="true" />
          <Spinner size={size} tone={tone} />
        </span>
        <span className="sr-only">{label}</span>
      </div>
    </div>
  )
}

export { Spinner }
