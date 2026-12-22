import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reloadOnNewVersion } from '../new-version'

const reload = vi.fn()
const missingFile = () => window.dispatchEvent(new Event('vite:preloadError'))

beforeEach(() => {
  vi.useFakeTimers()
  sessionStorage.clear()
  reload.mockClear()
})
afterEach(() => vi.useRealTimers())

it('loads the new version when a deployment removed the files of this one', () => {
  const stop = reloadOnNewVersion(reload)
  missingFile()
  expect(reload).toHaveBeenCalledOnce()
  stop()
})

it('does not reload in a loop when the file is really missing', () => {
  const stop = reloadOnNewVersion(reload)
  missingFile()
  missingFile()
  expect(reload).toHaveBeenCalledOnce()
  stop()
})

it('reloads again for the next deployment', () => {
  const stop = reloadOnNewVersion(reload)
  missingFile()
  vi.advanceTimersByTime(10 * 60 * 1000)
  missingFile()
  expect(reload).toHaveBeenCalledTimes(2)
  stop()
})
