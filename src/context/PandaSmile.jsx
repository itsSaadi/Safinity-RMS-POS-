import { createContext, useContext, useMemo, useState } from 'react'

const PandaSmileContext = createContext({
  smiling: false,
  hoverItem: () => {},
  leaveItem: () => {},
})

export function PandaSmileProvider({ children }) {
  const [hoverCount, setHoverCount] = useState(0)
  const value = useMemo(() => ({
    smiling: hoverCount > 0,
    hoverItem: () => setHoverCount((count) => count + 1),
    leaveItem: () => setHoverCount((count) => Math.max(0, count - 1)),
  }), [hoverCount])

  return <PandaSmileContext.Provider value={value}>{children}</PandaSmileContext.Provider>
}

export function usePandaSmile() {
  return useContext(PandaSmileContext)
}
