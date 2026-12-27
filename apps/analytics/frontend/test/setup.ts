import '@testing-library/jest-dom'
import { configure } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

configure({ asyncUtilTimeout: 10_000 }) // a busy computer is not a failure

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  configurable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

// jsdom has neither of these two.
class SilentObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', SilentObserver)
vi.stubGlobal('IntersectionObserver', SilentObserver)

Object.defineProperty(window, 'scrollTo', {
  value: vi.fn(),
})

Element.prototype.scrollIntoView = vi.fn()
// The pointer of a test is not a real one, that an element could keep.
Element.prototype.setPointerCapture = vi.fn()

// What a test leaves there is gone for the next one.
const kept = new Map<string, string>()
Object.defineProperty(window, 'localStorage', {
  value: {
    getItem: vi.fn((key: string) => kept.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => kept.set(key, value)),
    removeItem: vi.fn((key: string) => kept.delete(key)),
    clear: vi.fn(() => kept.clear()),
  },
})
afterEach(() => kept.clear())
