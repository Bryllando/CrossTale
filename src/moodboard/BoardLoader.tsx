import { useEffect, useState } from 'react'

import { useOpening } from '../opening'

// Keep the short board introduction independent of the chunk download.
export default function BoardLoader({ ready }: { ready: boolean }) {
  const [holding, setHolding] = useState(() =>
    !matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    if (!holding) return
    const timer = setTimeout(() => setHolding(false), 650)
    return () => clearTimeout(timer)
  }, [holding])
  useOpening(!ready || holding ? 'canvas' : null)
  return null
}
