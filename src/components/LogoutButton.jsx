import { useState } from 'react'
import { createPortal } from 'react-dom'
import { LogOut } from 'lucide-react'
import { usePos } from '../context/PosContext'
import { BusySpinner } from './ui/ModuleLoader'

export default function LogoutButton({ size = 'md' }) {
  const { signOut, user } = usePos()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const name = user?.name || 'This cashier'
  const compact = size === 'sm'

  const leave = async () => {
    setBusy(true)
    try {
      await signOut()
    } finally {
      setBusy(false)
      setOpen(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#fecdd3] bg-[#fff1f2] font-semibold text-[#be123c] active:bg-[#ffe4e6] ${compact ? 'h-9 px-3 text-xs' : 'h-12 px-4 text-sm'}`}
      >
        <LogOut size={compact ? 14 : 15} />
        Log out
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[90] grid place-items-center bg-[#0f172a]/35 p-4" onClick={() => !busy && setOpen(false)}>
          <div
            role="dialog"
            aria-labelledby="logout-title"
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-[#e2e8f0] bg-white p-5 text-[#0f172a] shadow-[0_24px_50px_-20px_rgba(15,23,42,0.45)]"
          >
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#fff1f2] text-[#be123c]">
              <LogOut size={20} />
            </span>
            <h2 id="logout-title" className="mt-3 text-lg font-semibold">Log out of this register?</h2>
            <p className="mt-1 text-sm leading-relaxed text-[#64748b]">
              {name} will return to the sign-in screen. Orders saved on this device stay here until the next sign-in.
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setOpen(false)}
                className="h-11 flex-1 rounded-2xl bg-[#f1f5f9] text-sm font-semibold text-[#334155] disabled:opacity-60"
              >
                Stay signed in
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={leave}
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-[#be123c] text-sm font-semibold text-white disabled:opacity-60"
              >
                {busy ? <><BusySpinner /> Log out</> : 'Log out'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
