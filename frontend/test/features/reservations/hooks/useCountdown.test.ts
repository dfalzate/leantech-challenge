import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCountdown } from '#src/features/reservations/hooks/useCountdown.ts'

const NOW = new Date('2026-12-19T18:00:00.000Z')

describe('useCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns the time left and ticks every second', () => {
    const { result } = renderHook(() =>
      useCountdown('2026-12-19T18:10:00.000Z'),
    )

    expect(result.current).toBe(10 * 60 * 1000)

    act(() => vi.advanceTimersByTime(1000))

    expect(result.current).toBe(10 * 60 * 1000 - 1000)
  })

  it('stops at zero once the deadline passes', () => {
    const { result } = renderHook(() =>
      useCountdown('2026-12-19T18:00:02.000Z'),
    )

    act(() => vi.advanceTimersByTime(5000))

    expect(result.current).toBe(0)
  })

  it('is zero for a deadline already in the past', () => {
    const { result } = renderHook(() =>
      useCountdown('2026-12-19T17:59:00.000Z'),
    )

    expect(result.current).toBe(0)
  })
})
