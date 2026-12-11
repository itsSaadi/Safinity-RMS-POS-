import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { ArrowLeft, Bell, ChefHat, ClipboardList, Home, LayoutGrid, LogOut, Maximize2, Minimize2, RefreshCw } from 'lucide-react'
import { employee, restaurant } from '../data/catalog'
import BrandColorPicker from '../components/BrandColorPicker'
import BranchHours from '../components/BranchHours'
import BranchLogo from '../components/BranchLogo'
import OfflineToggle from '../components/OfflineToggle'
import { PendingBellBadge, usePendingOrders } from '../components/orders/PendingOrdersInbox'
import { usePos } from '../context/PosContext'

export default function TopBar({ onBack, onHome, onOrders, onKitchen, onMore, onBell }) {
  const { user, refreshDesk, refreshing, signOut, branchLabel, can, kitchenEnabled } = usePos()
  const pending = usePendingOrders()
  const location = useLocation()
  const onHomePage = location.pathname === '/'
  const onOrdersPage = location.pathname === '/orders'
  const [full, setFull] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [menuPos, setMenuPos] = useState(null)
  const profileRef = useRef(null)
  const menuRef = useRef(null)
  const person = user?.name || employee.name || 'Cashier'
  const role = user?.role_name || user?.role || employee.role || 'Staff'
  const initials = person
    .split(' ')
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'U'

  useEffect(() => {
    const onFull = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFull)
    return () => document.removeEventListener('fullscreenchange', onFull)
  }, [])

  useLayoutEffect(() => {
    if (!profileOpen || !profileRef.current) {
      setMenuPos(null)
      return undefined
    }
    const place = () => {
      const rect = profileRef.current.getBoundingClientRect()
      setMenuPos({
        top: rect.bottom + 8,
        right: Math.max(8, window.innerWidth - rect.right),
      })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [profileOpen])

  useEffect(() => {
    if (!profileOpen) return undefined
    const onDoc = (event) => {
      if (profileRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return
      setProfileOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setProfileOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [profileOpen])

  const toggleFull = () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.()
    else document.exitFullscreen?.()
  }

  return (
    <header className="relative z-40 flex shrink-0 items-center justify-between gap-2 px-3 py-2">
      <div className="flex items-center gap-1.5">
        <BranchLogo size={36} className="rounded-xl border border-[#d9e4f5] p-0.5" />
        <button type="button" aria-label="Back" onClick={onBack} className="grid h-9 w-9 place-items-center rounded-full border border-[var(--pos-border)] bg-white/80 text-[var(--pos-text)] active:bg-white">
          <ArrowLeft size={16} />
        </button>
        <button
          type="button"
          aria-label="Home"
          aria-current={onHomePage ? 'page' : undefined}
          onClick={onHome}
          className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold ${
            onHomePage
              ? 'bg-[var(--pos-dark)] text-white active:bg-black'
              : 'border border-[var(--pos-border)] bg-white/80 text-[var(--pos-text)] active:bg-white'
          }`}
        >
          <Home size={14} />
          Home
        </button>
        {can('order:read') && (
          <button
            type="button"
            aria-current={onOrdersPage ? 'page' : undefined}
            onClick={onOrders}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold ${
              onOrdersPage
                ? 'bg-[var(--pos-dark)] text-white active:bg-black'
                : 'border border-[var(--pos-border)] bg-white/80 text-[var(--pos-text)] active:bg-white'
            }`}
          >
            <ClipboardList size={14} />
            Today Orders
          </button>
        )}
        <BranchHours size="dense" />
        <BrandColorPicker />
      </div>
      <div className="flex min-w-0 items-center justify-end gap-1.5">
        <div className="flex items-center gap-1.5 overflow-x-auto">
        <OfflineToggle compact />
        <button
          type="button"
          aria-label="Refresh menu"
          disabled={refreshing}
          onClick={() => refreshDesk()}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--pos-border)] bg-white/80 px-3 text-xs font-medium active:bg-white disabled:opacity-60"
        >
          <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          Refresh
        </button>
        {kitchenEnabled && can('kitchen:read') && <Pill icon={ChefHat} label="Kitchen" onClick={onKitchen} />}
        <Pill icon={LayoutGrid} label="More" onClick={onMore} />
        </div>
        <div ref={profileRef} className="relative shrink-0">
          <button
            type="button"
            aria-label="Account"
            aria-expanded={profileOpen}
            onClick={() => setProfileOpen((value) => !value)}
            className="flex h-9 items-center gap-1.5 rounded-full border border-[var(--pos-border)] bg-white/80 py-0.5 pl-0.5 pr-2.5 active:bg-white"
          >
            <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--pos-accent,#1e293b)] text-[11px] font-bold text-white">
              {initials}
            </span>
            <span className="max-w-[7rem] truncate text-left text-xs font-semibold text-[var(--pos-text)]">
              {person}
            </span>
          </button>
        </div>
        {profileOpen && menuPos && createPortal(
          <div
            ref={menuRef}
            style={{ position: 'fixed', top: menuPos.top, right: menuPos.right, zIndex: 80 }}
            className="w-[min(92vw,320px)] overflow-hidden rounded-2xl border border-[#d9e4f5] bg-white text-[#0f172a] shadow-[0_18px_40px_-16px_rgba(30,41,59,0.28)]"
          >
            <div className="p-4">
              <p className="font-display text-2xl leading-none">{person}</p>
              <p className="mt-1 text-sm text-[#64748b]">{role} · {restaurant.counter}</p>
              <div className="mt-4 flex items-center gap-3 rounded-2xl bg-[#eef3fb] px-4 py-3 text-sm">
                <BranchLogo size={40} className="rounded-xl" />
                <p className="text-[#64748b]">{branchLabel || 'Safinity RMS'}</p>
                {user?.email && <p className="mt-1 truncate text-[#64748b]">{user.email}</p>}
                {user?.phone && <p className="mt-0.5 text-[#64748b]">{user.phone}</p>}
              </div>
              <BranchHours variant="card" className="mt-3" />
              <button
                type="button"
                onClick={async () => {
                  setProfileOpen(false)
                  await signOut()
                }}
                className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-brand text-sm font-extrabold text-white"
              >
                <LogOut size={16} />
                Log out
              </button>
            </div>
            <button type="button" onClick={() => setProfileOpen(false)} className="w-full border-t border-[#d9e4f5] py-3 text-sm font-semibold text-[#64748b]">
              Close
            </button>
          </div>,
          document.body,
        )}
        <button type="button" aria-label={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggleFull} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[var(--pos-border)] bg-white/80 active:bg-white">
          {full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
        <button
          type="button"
          aria-label="Notifications"
          onClick={() => {
            onBell?.()
            pending.refresh({ silent: false })
          }}
          className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[var(--pos-border)] bg-white/80 active:bg-white"
        >
          <Bell size={14} />
          <PendingBellBadge />
        </button>
      </div>
    </header>
  )
}

function Pill({ icon: Icon, label, onClick }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--pos-border)] bg-white/80 px-3 text-xs font-medium active:bg-white">
      <Icon size={13} />
      {label}
    </button>
  )
}
