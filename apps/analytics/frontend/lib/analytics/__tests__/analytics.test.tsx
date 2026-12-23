import { describe, it, expect, vi } from 'vitest'
import { useEffect } from 'react'
import { render, renderHook } from '@testing-library/react'
import { AnalyticsProvider, useAnalytics } from '../index'
import type { AnalyticsAdapter } from '../index'

describe('useAnalytics', () => {
  it('returns no-op adapter by default — track does not throw', () => {
    const { result } = renderHook(() => useAnalytics())
    expect(() => result.current.track('test_event', { foo: 'bar' })).not.toThrow()
  })

  it('returns no-op adapter by default — page does not throw', () => {
    const { result } = renderHook(() => useAnalytics())
    expect(() => result.current.page('/dashboard')).not.toThrow()
  })

  it('calls custom adapter track when provided', () => {
    const adapter: AnalyticsAdapter = { track: vi.fn(), page: vi.fn() }
    const { result } = renderHook(() => useAnalytics(), {
      wrapper: ({ children }) => (
        <AnalyticsProvider adapter={adapter}>{children}</AnalyticsProvider>
      ),
    })
    result.current.track('chart_viewed', { chart_type: 'trend' })
    expect(adapter.track).toHaveBeenCalledWith('chart_viewed', { chart_type: 'trend' })
  })

  it('calls custom adapter page when provided', () => {
    const adapter: AnalyticsAdapter = { track: vi.fn(), page: vi.fn() }
    const { result } = renderHook(() => useAnalytics(), {
      wrapper: ({ children }) => (
        <AnalyticsProvider adapter={adapter}>{children}</AnalyticsProvider>
      ),
    })
    result.current.page('/trends')
    expect(adapter.page).toHaveBeenCalledWith('/trends')
  })

  it('uses no-op adapter when AnalyticsProvider has no adapter prop', () => {
    const { result } = renderHook(() => useAnalytics(), {
      wrapper: ({ children }) => <AnalyticsProvider>{children}</AnalyticsProvider>,
    })
    expect(() => result.current.track('test_event')).not.toThrow()
    expect(() => result.current.page('/test')).not.toThrow()
  })

  it('lets a page leave, even when the tool that listens answers a promise', () => {
    function Page() {
      const { track } = useAnalytics()
      useEffect(() => track('chart_viewed'), [track])
      return null
    }
    const umami = { track: () => Promise.resolve(), page: () => Promise.resolve() }
    const { unmount } = render(<Page />, {
      wrapper: ({ children }) => <AnalyticsProvider adapter={umami}>{children}</AnalyticsProvider>,
    })
    expect(unmount).not.toThrow()
  })
})
