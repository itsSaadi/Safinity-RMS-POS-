import { useEffect, useRef } from 'react'
import { usePos } from '../context/PosContext'

const POLL_MS = 120_000

/**
 * Quietly refresh today's orders while this screen is mounted.
 * Pauses in background tabs, skips offline, and never stacks requests.
 */
export function useOrdersPoll({ enabled = true } = {}) {
  const { loadOrders, offline, branchId, user } = usePos()
  const loadRef = useRef(loadOrders)
  loadRef.current = loadOrders
  const userId = user?.id || user?._id || ''

  useEffect(() => {
    if (!enabled || !branchId || !userId || offline) return undefined

    let alive = true
    let busy = false
    let timer = 0

    const refresh = async () => {
      if (!alive || busy) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      busy = true
      try {
        await loadRef.current(undefined, undefined, { force: true, silent: true })
      } catch {
        // loadOrders already surfaces failures
      } finally {
        busy = false
      }
    }

    timer = window.setInterval(refresh, POLL_MS)

    const onVisibility = () => {
      if (!alive) return
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      alive = false
      busy = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [enabled, branchId, userId, offline])
}
