import { useEffect, useState } from 'react'

/**
 * Milliseconds left until `expiresAt`, updated every second and never below 0.
 * Display only: it uses the client clock, so the backend still decides expiry.
 */
export function useCountdown(expiresAt: string): number {
  const deadline = Date.parse(expiresAt)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= deadline) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [deadline])

  return Math.max(0, deadline - now)
}
