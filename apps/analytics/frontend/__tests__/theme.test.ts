import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, expect, it, vi } from 'vitest'
import { useAppStore } from '@/stores'

const FILE = resolve(import.meta.dirname, '../../public/theme.js')

/** Whether the page is dark before React is there, on a computer in this theme. */
function isDarkOn(computer: 'light' | 'dark') {
  vi.stubGlobal('matchMedia', () => ({ matches: computer === 'dark' }))
  window.eval(readFileSync(FILE, 'utf8'))
  return document.documentElement.classList.contains('dark')
}

beforeEach(() => document.documentElement.classList.remove('dark'))

it('opens in the theme that was chosen', () => {
  useAppStore.getState().setTheme('dark')
  expect(isDarkOn('light')).toBe(true)
})

it('stays light on a dark computer when that was chosen', () => {
  useAppStore.getState().setTheme('light')
  expect(isDarkOn('dark')).toBe(false)
})

it('follows the computer when nothing was chosen', () => {
  useAppStore.getState().setTheme('system')
  expect(isDarkOn('dark')).toBe(true)
})

it('follows the computer the first time too', () => {
  expect(isDarkOn('dark')).toBe(true)
})
