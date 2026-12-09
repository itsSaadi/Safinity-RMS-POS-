import { Outlet, useLocation } from 'react-router-dom'
import { useOrdersPoll } from '../../hooks/useOrdersPoll'
import { useLayout } from '../../layoutPref'
import { OfflineBar } from '../OfflineToggle'
import { PendingOrdersProvider } from '../orders/PendingOrdersInbox'
import TopBar, { BottomNav } from './TopBar'
import Toaster from '../ui/Toaster'

/** Live order screens only — poll stops as soon as you leave these routes. */
const ORDER_POLL_PATHS = new Set(['/', '/orders', '/kitchen'])

export default function AppShell() {
  const layout = useLayout()
  const { pathname } = useLocation()
  useOrdersPoll({ enabled: ORDER_POLL_PATHS.has(pathname) })

  return (
    <PendingOrdersProvider>
      {layout === 'light' && pathname === '/' ? (
        <div className="h-dvh overflow-hidden">
          <Outlet />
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
