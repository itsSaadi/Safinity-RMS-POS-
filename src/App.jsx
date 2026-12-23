import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { MotionConfig } from 'framer-motion'
import { AlertCircle } from 'lucide-react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { branchLogoUrl, MAIN_LOGO } from './components/BranchLogo'
import { PosProvider, usePos } from './context/PosContext'
import { PandaSmileProvider } from './context/PandaSmile'
import { useLayout } from './layoutPref'
import LightCounter from './light/LightCounter'
import AppShell from './components/layout/AppShell'
import HomePage from './pages/HomePage'
import OrdersPage from './pages/OrdersPage'
import KitchenPage from './pages/KitchenPage'
import MorePage from './pages/MorePage'
import LoginPage from './pages/LoginPage'
import RidersPage from './pages/PeoplePages'
import { CashPage, ExpensesPage, StatsPage } from './pages/DeskPages'
import SettingsPage from './pages/SettingsPage'
import BranchDevicesPage from './pages/BranchDevicesPage'
import CollectPayment from './components/orders/CollectPayment'
import BootLoader from './components/ui/BootLoader'

function DeskNotice({ message }) {
  const [seen, setSeen] = useState('')

  useEffect(() => {
    if (!message) setSeen('')
  }, [message])

  useEffect(() => {
    if (!message || seen === message) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setSeen(message)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [message, seen])

  if (!message || seen === message) return null
  const close = () => setSeen(message)
  const saved = /not reachable|saved data|cached/i.test(message)

  return createPortal(
    <div className="fixed inset-0 z-[90] grid place-items-center bg-brand/35 p-4" onClick={close}>
      <div
        role="alertdialog"
        aria-labelledby="desk-notice-title"
        aria-describedby="desk-notice-body"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-sm rounded-3xl border border-[#e2e8f0] bg-white p-5 text-[#0f172a] shadow-[0_24px_50px_-20px_rgba(15,23,42,0.45)]"
      >
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#fff1f2] text-[#be123c]">
          <AlertCircle size={22} />
        </span>
        <h2 id="desk-notice-title" className="mt-3 text-lg font-semibold">
          {saved ? 'Working from saved data' : 'Notice'}
        </h2>
        <p id="desk-notice-body" className="mt-1 text-sm leading-relaxed text-[#64748b]">{message}</p>
        <button type="button" onClick={close} className="mt-5 h-11 w-full rounded-2xl bg-brand text-sm font-semibold text-white">
          Continue
        </button>
      </div>
    </div>,
    document.body,
  )
}

function Permit({ permission, children }) {
  const { can } = usePos()
  if (!can(permission)) return <Navigate to="/" replace />
  return children
}

function setTabIcon(href) {
  const src = String(href || MAIN_LOGO).trim() || MAIN_LOGO
  let link = document.getElementById('app-favicon')
  if (!link) {
    link = document.createElement('link')
    link.id = 'app-favicon'
    link.rel = 'icon'
    document.head.appendChild(link)
  }
  link.type = /\.svg(\?|$)/i.test(src) ? 'image/svg+xml' : 'image/png'
  if (link.getAttribute('href') !== src) link.href = src
}

function ShiftGate() {
  const { user, booting, signIn, deskError, branches, branchId, branchLabel, selectBranch, can } = usePos()

  useEffect(() => {
    document.title = branchLabel ? `${branchLabel} · Safinity RMS` : 'Safinity RMS'
  }, [branchLabel])

  useEffect(() => {
    setTabIcon(branchLogoUrl(user))
  }, [user?.branch?.logoUrl, user?.branch?.logo, user?.restaurant?.logoUrl, user?.restaurant?.logo, branchId])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (email, password) => {
    setBusy(true)
    setError('')
    try {
      await signIn(email, password)
    } catch (err) {
      setError(err.message || 'Sign in failed')
    } finally {
      setBusy(false)
    }
  }

  if (booting) {
    return <BootLoader />
  }
  if (user) {
    return (
      <>
        <DeskNotice message={deskError} />
        {branches.length > 1 && can('branch:read') && (
          <div className="fixed bottom-20 right-4 z-[60] lg:bottom-4">
            <select
              value={branchId}
              onChange={(event) => selectBranch(event.target.value)}
              className="h-11 rounded-full border border-line bg-surface px-4 text-sm font-semibold shadow-card"
            >
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>{branch.name || branch.label}</option>
              ))}
            </select>
          </div>
        )}
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<CounterPage />} />
            <Route path="orders" element={<Permit permission="order:read"><OrdersPage /></Permit>} />
            <Route path="kitchen" element={<Permit permission="kitchen:read"><KitchenPage /></Permit>} />
            <Route path="more" element={<MorePage />} />
            <Route path="history" element={<Permit permission="order:read"><OrdersPage source="history" /></Permit>} />
            <Route path="riders" element={<Permit permission="rider:read"><RidersPage /></Permit>} />
            <Route path="stats" element={<Permit permission="report:read"><StatsPage /></Permit>} />
            <Route path="expenses" element={<Permit permission="expense:read"><ExpensesPage /></Permit>} />
            <Route path="cash" element={<Permit permission="cash_closing:read"><CashPage /></Permit>} />
            <Route path="devices" element={<Permit permission="branch:read"><BranchDevicesPage /></Permit>} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </>
    )
  }
  return <LoginPage onSubmit={submit} busy={busy} error={error} />
}

function CounterPage() {
  const layout = useLayout()
  return (
    <>
      {layout === 'light' ? <LightCounter /> : <HomePage />}
      <CollectPayment />
    </>
  )
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <PosProvider>
        <PandaSmileProvider>
          <ShiftGate />
        </PandaSmileProvider>
      </PosProvider>
    </MotionConfig>
  )
}
