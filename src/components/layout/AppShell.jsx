import { Outlet, useLocation } from 'react-router-dom'
import { useOrdersPoll } from '../../hooks/useOrdersPoll'
import { useLayout } from '../../layoutPref'
import { OfflineBar } from '../OfflineToggle'
import { PendingOrdersProvider } from '../orders/PendingOrdersInbox'
import LightTopBar from '../../light/TopBar'
import TopBar, { BottomNav } from './TopBar'
import Toaster from '../ui/Toaster'
import '../../light/theme.css'

/** Live order screens only — poll stops as soon as you leave these routes. */
const ORDER_POLL_PATHS = new Set(['/', '/orders', '/kitchen'])

export default function AppShell() {
  const layout = useLayout()
  const { pathname } = useLocation()
  const lightHome = layout === 'light' && pathname === '/'
  const lightShell = layout === 'light' && pathname !== '/'
  useOrdersPoll({ enabled: ORDER_POLL_PATHS.has(pathname) })

  return (
    <PendingOrdersProvider>
      {lightHome ? (
        <div className="h-dvh overflow-hidden">
          <Outlet />
          <Toaster />
        </div>
      ) : lightShell ? (
        <div className="pos-light flex h-dvh flex-col overflow-hidden">
          <LightTopBar />
          <OfflineBar />
          <main className="min-h-0 flex-1 overflow-hidden">
            <div className="h-full">
              <Outlet />
            </div>
          </main>
          <BottomNav />
          <Toaster />
        </div>
      ) : (
        <div className="flex h-dvh flex-col overflow-hidden">
          <TopBar />
          <OfflineBar />
          <main className="min-h-0 flex-1 overflow-hidden">
            <div className="h-full">
              <Outlet />
            </div>
          </main>
          <BottomNav />
          <Toaster />
        </div>
      )}
    </PendingOrdersProvider>
  )
}
