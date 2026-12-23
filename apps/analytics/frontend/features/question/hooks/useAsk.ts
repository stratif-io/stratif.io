import { useCallback } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { follow, pageWords, readScope, writeScope, type Scope } from '@/lib/scope'
import { lastScope } from './useScope'

export interface Question extends Partial<Omit<Scope, 'connection'>> {
  /** Another page, which starts without any word of its own. */
  path?: string
  /** The words of the page. `null` is not worth saying. */
  words?: Record<string, string | null>
  /** Back does not come here. */
  replace?: boolean
}

/** The address of a question, for a link. */
export function useAddressOf() {
  const { pathname } = useLocation()
  const [address] = useSearchParams()

  return useCallback(
    ({ path = pathname, words = {}, ...change }: Question) => {
      const next = new URLSearchParams(path === pathname ? pageWords(address) : '')
      for (const [name, word] of Object.entries(words)) {
        if (word === null) next.delete(name)
        else next.set(name, word)
      }
      const now = readScope(address, lastScope())
      const unit = change.range ? follow(now, change.range) : now.unit
      return `${path}?${writeScope(next, { ...now, unit, ...change })}`
    },
    [address, pathname]
  )
}

/** Asks something else: the question goes to the address, and the page answers it. */
export function useAsk() {
  const navigate = useNavigate()
  const { state } = useLocation()
  const addressOf = useAddressOf()
  return useCallback(
    // The same question seen another way keeps its place: the page of a list, for instance.
    ({ replace, ...question }: Question) =>
      navigate(addressOf(question), replace ? { replace, state } : undefined),
    [addressOf, navigate, state]
  )
}
