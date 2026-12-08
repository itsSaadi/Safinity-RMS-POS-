import { useState } from 'react'
import { usePos } from '../context/PosContext'
import { numericText } from '../utils/format'
import { BusySpinner } from './ui/ModuleLoader'

export default function OpenShiftCard() {
  const { user, openShift, refreshShift, toast } = usePos()
  const carried = Number(user?.branch?.cashOpeningFloat)
  const [balance, setBalance] = useState(() => (carried > 0 ? String(carried) : ''))
  const [remarks, setRemarks] = useState('')
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      await openShift({ openingBalance: balance, remarks })
      toast('Shift opened')
    } catch (err) {
      toast(err.message || 'Could not open the shift', 'bad')
    } finally {
      setBusy(false)
    }
  }

  const checkAgain = async () => {
    if (checking) return
    setChecking(true)
    try {
      const snapshot = await refreshShift()
      if (snapshot?.currentShift) toast('Shift is open')
      else toast('No shift is open yet', 'warn')
    } catch (err) {
      toast(err.message || 'Could not check the shift', 'bad')
    } finally {
      setChecking(false)
    }
  }

  return (
    <form onSubmit={submit} className="w-full max-w-md rounded-3xl border border-[#e2e8f0] bg-white p-5 shadow-[0_18px_40px_-24px_rgba(15,23,42,0.45)]">
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#64748b]">Drawer</p>
      <h2 className="mt-1 text-xl font-semibold text-[#0f172a]">Open shift</h2>
      <p className="mt-1 text-sm text-[#64748b]">Enter the opening balance before taking orders.</p>

      <label className="mt-4 block text-[11px] font-bold uppercase tracking-[0.14em] text-[#64748b]">
        Opening balance
        <input
          value={balance}
          inputMode="decimal"
          disabled={busy}
          placeholder="0"
          onChange={(event) => setBalance(numericText(event.target.value))}
          className="mt-1 h-12 w-full rounded-2xl border border-[#e2e8f0] bg-[#f8fafc] px-3 text-lg font-semibold tabular-nums text-[#0f172a] outline-none disabled:opacity-60"
        />
      </label>

      <label className="mt-3 block text-[11px] font-bold uppercase tracking-[0.14em] text-[#64748b]">
        Remarks
        <input
          value={remarks}
          disabled={busy}
          maxLength={200}
          placeholder="Optional"
          onChange={(event) => setRemarks(event.target.value)}
          className="mt-1 h-11 w-full rounded-2xl border border-[#e2e8f0] bg-[#f8fafc] px-3 text-sm font-semibold text-[#0f172a] outline-none placeholder:text-[#94a3b8] disabled:opacity-60"
        />
      </label>

      <button
        type="submit"
        disabled={busy}
        className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-2xl bg-[#0f172a] text-sm font-bold text-white disabled:opacity-40"
      >
        {busy ? <span className="inline-flex items-center justify-center gap-2"><BusySpinner /> Open shift</span> : 'Open shift'}
      </button>
      <button
        type="button"
        onClick={checkAgain}
        disabled={checking}
        className="mt-2 inline-flex h-9 w-full items-center justify-center gap-2 text-xs font-semibold text-[#64748b] disabled:opacity-50"
      >
        {checking ? <><BusySpinner tone="slate" /> Check again</> : 'Check again'}
      </button>
    </form>
  )
}
