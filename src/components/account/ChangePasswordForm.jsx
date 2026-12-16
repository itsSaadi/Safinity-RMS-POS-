import { useState } from 'react'
import { changePassword } from '../../api'
import { usePos } from '../../context/PosContext'

export default function ChangePasswordForm() {
  const { signOut } = usePos()
  const [open, setOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 flex h-11 w-full items-center justify-center rounded-2xl bg-[#eef3fb] text-sm font-extrabold text-[#0f172a]"
      >
        Change password
      </button>
    )
  }

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    if (!currentPassword) {
      setError('Enter the current password')
      return
    }
    if (newPassword.length < 8) {
      setError('Use at least 8 characters')
      return
    }
    setBusy(true)
    setError('')
    try {
      await changePassword({ currentPassword, newPassword })
      await signOut()
    } catch (err) {
      setError(err.message || 'Could not change the password')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-2">
      <input
        type="password"
        autoComplete="current-password"
        placeholder="Current password"
        value={currentPassword}
        onChange={(event) => setCurrentPassword(event.target.value)}
        className="h-11 w-full rounded-2xl border border-[#d9e4f5] px-3 text-sm font-semibold outline-none"
      />
      <input
        type="password"
        autoComplete="new-password"
        placeholder="New password (8+)"
        value={newPassword}
        onChange={(event) => setNewPassword(event.target.value)}
        className="h-11 w-full rounded-2xl border border-[#d9e4f5] px-3 text-sm font-semibold outline-none"
      />
      {error && <p className="text-xs font-semibold text-red-500">{error}</p>}
      <p className="text-[11px] text-[#64748b]">Saving signs you out on every device.</p>
      <button
        type="submit"
        disabled={busy}
        className="flex h-11 w-full items-center justify-center rounded-2xl bg-brand text-sm font-extrabold text-white disabled:opacity-60"
      >
        {busy ? 'Saving…' : 'Update and sign out'}
      </button>
      <button
        type="button"
        onClick={() => { setOpen(false); setError('') }}
        className="h-9 w-full text-sm font-semibold text-[#64748b]"
      >
        Back
      </button>
    </form>
  )
}
