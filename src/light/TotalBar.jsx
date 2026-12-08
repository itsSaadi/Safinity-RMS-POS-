import { Banknote, Clock3, Printer, X } from 'lucide-react'
import { money } from './money'

export default function TotalBar({
  total,
  onPayNow,
  onPayLater,
  onPrint,
  editing,
  onCancelEdit,
}) {
  return (
    <div className="mx-3 mb-1.5 space-y-1">
      <div className="flex items-end justify-between px-1">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--pos-muted)]">Total</span>
        <span className="text-lg font-bold leading-none tabular-nums text-[var(--pos-text)]">{money(total)}</span>
      </div>
      {editing ? (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={onPrint}
              className="inline-flex h-8 items-center justify-center gap-0.5 rounded-lg border border-transparent bg-[#e0f2fe] px-1 text-[10px] font-semibold whitespace-nowrap text-[#0369a1] active:brightness-95"
            >
              <Printer size={11} className="shrink-0" />
              Open order
            </button>
            <button
              type="button"
              onClick={onPayLater}
              className="inline-flex h-8 items-center justify-center gap-0.5 rounded-lg border border-[var(--pos-border)] bg-[#f8fafc] px-1 text-[10px] font-semibold whitespace-nowrap text-[var(--pos-text)] active:bg-[#eef3fb]"
            >
              <Clock3 size={11} className="shrink-0 text-[var(--pos-muted)]" />
              Place order
            </button>
            <button
              type="button"
              onClick={onPayNow}
              className="inline-flex h-8 items-center justify-center gap-0.5 rounded-lg bg-[var(--pos-success)] px-1 text-[10px] font-semibold whitespace-nowrap text-white active:brightness-95"
            >
              <Banknote size={11} className="shrink-0" />
              Complete order
            </button>
          </div>
          <button
            type="button"
            onClick={onCancelEdit}
            className="inline-flex h-7 w-full items-center justify-center gap-1 rounded-lg text-[10px] font-semibold text-[var(--pos-muted)] active:bg-[#f8fafc]"
          >
            <X size={12} className="shrink-0" />
            Cancel edit
          </button>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onPayLater}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-[var(--pos-border)] bg-[#f8fafc] px-2 text-[11px] font-semibold text-[var(--pos-text)] active:bg-[#eef3fb]"
          >
            <Clock3 size={13} className="shrink-0 text-[var(--pos-muted)]" />
            Place order
          </button>
          <button
            type="button"
            onClick={onPayNow}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-[var(--pos-success)] px-2 text-[11px] font-semibold text-white active:brightness-95"
          >
            <Banknote size={13} className="shrink-0" />
            Complete order
          </button>
        </div>
      )}
    </div>
  )
}
