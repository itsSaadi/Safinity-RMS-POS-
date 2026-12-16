import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { usePos } from '../../context/PosContext'

export default function Toaster() {
  const { toasts, dismissToast } = usePos()

  return (
    <div className="pointer-events-none fixed right-3 top-3 z-[90] flex w-[min(92vw,360px)] flex-col gap-2 sm:right-4 sm:top-4">
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            layout
            initial={{ opacity: 0, y: -28, x: 12 }}
            animate={{ opacity: 1, y: 0, x: 0 }}
            exit={{ opacity: 0, y: -24, x: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
            className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-dock"
          >
            <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${toast.tone === 'bad' ? 'bg-red-500' : toast.tone === 'warn' ? 'bg-amber-500' : 'bg-orange-500'}`} />
            <p className="flex-1 text-sm font-semibold text-ink">{toast.message}</p>
            <button type="button" onClick={() => dismissToast(toast.id)} className="text-muted" aria-label="Dismiss">
              <X size={16} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
