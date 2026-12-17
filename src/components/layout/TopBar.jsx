import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Bell, ChefHat, ClipboardList, Home, LayoutGrid, LogOut, Maximize2, Minimize2, RefreshCw } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { employee, restaurant } from '../../data/catalog'
import BrandColorPicker from '../BrandColorPicker'
import BranchHours from '../BranchHours'
import BranchLogo from '../BranchLogo'
import OfflineToggle from '../OfflineToggle'
import { PendingBellBadge, PendingOrdersPanel, usePendingOrders } from '../orders/PendingOrdersInbox'
import ChangePasswordForm from '../account/ChangePasswordForm'
import { usePos } from '../../context/PosContext'
import { useLayout } from '../../layoutPref'

const morePaths = ['/more', '/history', '/riders', '/stats', '/expenses', '/cash', '/devices', '/settings']

const bottomLinks = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/orders', label: 'Today Orders', icon: ClipboardList, permission: 'order:read' },
  { to: '/kitchen', label: 'Kitchen', icon: ChefHat, permission: 'kitchen:read' },
  { to: '/more', label: 'More', icon: LayoutGrid },
]

function linkActive(path, link) {
  if (link.to === '/more') return morePaths.includes(path)
  if (link.end) return path === '/'
  return path === link.to
}

function useBottomLinks() {
  const { can, kitchenEnabled } = usePos()
  return bottomLinks.filter((link) => {
    if (link.to === '/kitchen' && !kitchenEnabled) return false
    return !link.permission || can(link.permission)
  })
}

export default function TopBar() {
  const { theme, signOut, user, branchLabel, refreshDesk, refreshing, can, kitchenEnabled } = usePos()
  const pending = usePendingOrders()
  const navigate = useNavigate()
  const lightBar = useLayout() === 'light' && theme !== 'dark'
  const person = user?.name || employee.name || 'Cashier'
  const role = user?.role_name || user?.role || employee.role || 'Staff'
  const initials = person
    .split(' ')
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'U'
  const location = useLocation()
  const onHomePage = location.pathname === '/'
  const onOrdersPage = location.pathname === '/orders'
  const [full, setFull] = useState(false)
  const [open, setOpen] = useState(null)
  const [menuPos, setMenuPos] = useState(null)
  const profileRef = useRef(null)
  const menuRef = useRef(null)

  useEffect(() => {
    const onFull = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFull)
    return () => document.removeEventListener('fullscreenchange', onFull)
  }, [])

  useLayoutEffect(() => {
    if (open !== 'profile' || !profileRef.current) {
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
  }, [open])

  useEffect(() => {
    if (open !== 'profile') return undefined
    const onDoc = (event) => {
      if (profileRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return
      setOpen(null)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(null)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const toggleFull = () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.()
    else document.exitFullscreen?.()
  }

  const pill = (active) => (
    lightBar
      ? (active
        ? 'bg-[var(--pos-dark,#0f172a)] text-white'
        : 'text-[var(--pos-text,#0f172a)] active:bg-white')
      : (active ? 'bg-orange-500 text-white' : 'text-white/70 hover:text-white')
  )

  return (
    <header
      className={`relative z-40 grid shrink-0 grid-cols-[auto_1fr_auto] items-center gap-2 px-3 py-2 md:px-4 ${
        lightBar
          ? 'border-b border-line bg-white/85 text-ink backdrop-blur-md'
          : 'bg-nav text-white'
      }`}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <BranchLogo size={36} className={`rounded-xl ${lightBar ? 'border border-[#d9e4f5] p-0.5' : ''}`} />
        <BranchHours size="dense" />
        <BrandColorPicker />
      </div>

      <nav
        className={`flex items-center justify-self-center gap-1 rounded-full p-1 ${
          lightBar ? 'border border-[var(--pos-border,#e2e8f0)] bg-white/70' : 'bg-white/5'
        }`}
      >
        <button
          type="button"
          aria-label="Home"
          aria-current={onHomePage ? 'page' : undefined}
          onClick={() => navigate('/')}
          className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold ${pill(onHomePage)}`}
        >
          <Home size={14} />
          Home
        </button>
        {can('order:read') && (
          <button
            type="button"
            aria-current={onOrdersPage ? 'page' : undefined}
            onClick={() => navigate('/orders')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold ${pill(onOrdersPage)}`}
          >
            <ClipboardList size={14} />
            Today Orders
          </button>
        )}
      </nav>

      <div className="flex min-w-0 items-center justify-self-end gap-1.5">
        <div
          className={`flex items-center gap-1 rounded-full p-1 ${
            lightBar ? 'border border-[var(--pos-border,#e2e8f0)] bg-white/70' : 'bg-white/5'
          }`}
        >
          <OfflineToggle joined />
          <ActionPill
            light={lightBar}
            joined
            label="Refresh"
            disabled={refreshing}
            onClick={() => refreshDesk()}
            icon={<RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />}
          />
          <ActionPill
            light={lightBar}
            joined
            label="More"
            onClick={() => navigate('/more')}
            icon={<LayoutGrid size={14} />}
          />
          {kitchenEnabled && can('kitchen:read') && (
            <ActionPill
              light={lightBar}
              joined
              label="Kitchen"
              onClick={() => navigate('/kitchen')}
              icon={<ChefHat size={14} />}
            />
          )}
        </div>

        <div ref={profileRef} className="relative shrink-0">
          <button
            type="button"
            aria-label="Account"
            aria-expanded={open === 'profile'}
            onClick={() => setOpen((value) => (value === 'profile' ? null : 'profile'))}
            className={`flex h-9 items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 ${
              lightBar ? 'border border-line bg-white/80 active:bg-white' : 'bg-white/8'
            }`}
          >
            <span className={`grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold ${lightBar ? 'bg-[var(--pos-accent,#1e293b)] text-white' : 'bg-orange-500 text-white'}`}>
              {initials}
            </span>
            <span className={`max-w-[7rem] truncate text-left text-xs font-semibold ${lightBar ? 'text-ink' : 'text-white'}`}>
              {person}
            </span>
          </button>
        </div>

        {open === 'profile' && menuPos && createPortal(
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
                <div className="min-w-0">
                  <p className="text-[#64748b]">{branchLabel || 'Safinity RMS'}</p>
                  {user?.email && <p className="mt-1 truncate text-[#64748b]">{user.email}</p>}
                  {user?.phone && <p className="mt-0.5 text-[#64748b]">{user.phone}</p>}
                </div>
              </div>
              <BranchHours variant="card" className="mt-3" />
              <ChangePasswordForm />
              <button
                type="button"
                onClick={async () => {
                  setOpen(null)
                  await signOut()
                }}
                className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-brand text-sm font-extrabold text-white"
              >
                <LogOut size={16} />
                Log out
              </button>
            </div>
            <button type="button" onClick={() => setOpen(null)} className="w-full border-t border-[#d9e4f5] py-3 text-sm font-semibold text-[#64748b]">
              Close
            </button>
          </div>,
          document.body,
        )}

        <IconButton light={lightBar} label={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggleFull}>
          {full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </IconButton>
        <IconButton
          light={lightBar}
          label="Notifications"
          onClick={() => {
            const next = open === 'bell' ? null : 'bell'
            setOpen(next)
            if (next === 'bell') pending.refresh({ silent: false })
          }}
        >
          <Bell size={14} />
          <PendingBellBadge />
        </IconButton>
      </div>

      <AnimatePresence>
        {open === 'bell' && (
          <Panel onClose={() => setOpen(null)}>
            <p className="px-4 pb-2 pt-4 text-xs font-bold uppercase tracking-[0.16em] text-muted">Notifications</p>
            <div className="max-h-[min(70vh,420px)] overflow-y-auto border-t border-line px-4 py-3">
              <PendingOrdersPanel />
            </div>
          </Panel>
        )}
      </AnimatePresence>
    </header>
  )
}

function ActionPill({ light, label, onClick, disabled, icon, joined = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold disabled:opacity-60 ${
        joined
          ? light
            ? 'text-ink active:bg-white'
            : 'text-white/90 active:bg-white/10'
          : light
            ? 'border border-line bg-white/80 text-ink active:bg-white'
            : 'bg-white/8 text-white/90 hover:bg-white/12'
      }`}
    >
      {icon}
      {label}
    </button>
  )
}

function IconButton({ children, label, onClick, disabled, light }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full disabled:opacity-50 ${
        light
          ? 'border border-line bg-white/80 text-ink active:bg-white'
          : 'bg-white/8 text-white/85 hover:bg-white/12'
      }`}
    >
      {children}
    </button>
  )
}

function Panel({ children, onClose }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      className="absolute right-4 top-12 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-dock"
    >
      {children}
      <button type="button" onClick={onClose} className="w-full border-t border-line py-3 text-sm font-semibold text-muted">
        Close
      </button>
    </motion.div>
  )
}

export function BottomNav() {
  const location = useLocation()
  const { theme } = usePos()
  const navLinks = useBottomLinks()
  const lightBar = useLayout() === 'light' && theme !== 'dark'
  return (
    <nav
      className={`fixed inset-x-0 bottom-0 z-40 grid px-2 py-2 lg:hidden ${lightBar ? 'border-t border-line bg-white/95 text-ink backdrop-blur' : 'border-t border-white/10 bg-nav text-white'}`}
      style={{ gridTemplateColumns: `repeat(${navLinks.length}, minmax(0, 1fr))` }}
    >
      {navLinks.map((link) => {
        const isActive = linkActive(location.pathname, link)
        return (
          <NavLink
            key={link.to}
            to={link.to}
            className={`flex flex-col items-center gap-1 rounded-2xl py-1 text-[11px] font-semibold ${isActive ? (lightBar ? 'text-orange-600' : 'text-orange-400') : lightBar ? 'text-muted' : 'text-white/60'}`}
          >
            <link.icon size={18} />
            {link.label === 'Today Orders' ? 'Orders' : link.label}
          </NavLink>
        )
      })}
    </nav>
  )
}
