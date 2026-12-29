import { useEffect, useRef } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { analysisPath } from '@/features/analyses/path'
import { lastScope } from '@/features/question/hooks/useScope'
import { pageWords, readScope, writeScope } from '@/lib/scope'
import { useAppStore } from '@/stores'

/** The pages that ask something, with the analyses: all of it is in their address. */
const QUESTIONS = [
  '/dashboard',
  '/thread',
  '/trends',
  '/funnel',
  '/retention',
  '/loyalty',
  '/paths',
  '/people',
  '/events',
  '/query-studio',
  '/pivot',
]
/** The same, with one page for each analysis, and for each address of the server. */
const MANY = [analysisPath(''), '/reference']

/**
 * Completes the address with what it does not say, and remembers it for the next page. The
 * connection is the only one that goes both ways: the menu changes it too.
 *
 * Returns false while the page would ask the wrong connection.
 */
export function useUrlSync(): boolean {
  const { pathname } = useLocation()
  const [address, setAddress] = useSearchParams()
  const active = useAppStore((state) => state.activeConnectionId)
  const setActive = useAppStore((state) => state.setActiveConnectionId)
  const remember = useAppStore((state) => state.remember)

  const asks = QUESTIONS.includes(pathname) || MANY.some((path) => pathname.startsWith(path))
  const wanted = address.get('conn')
  const previous = useRef(active)

  useEffect(() => {
    // The store has another one already: the next render is the one that counts.
    if (active !== useAppStore.getState().activeConnectionId) return
    const isChosen = active !== previous.current
    const isLeft = isChosen && wanted !== null && wanted === previous.current
    previous.current = active
    if (!asks) return

    if (wanted && wanted !== active && !isChosen) {
      previous.current = wanted
      setActive(wanted)
      return
    }
    // The words were about the events of the other connection.
    const about = isLeft ? new URLSearchParams() : address
    const scope = { ...readScope(address, lastScope()), connection: active }
    if (isLeft) Object.assign(scope, { filters: {}, people: null })
    remember(scope, pathname, pageWords(about))
    const full = writeScope(about, scope)
    if (full.toString() !== address.toString()) setAddress(full, { replace: !isLeft })
  }, [active, address, asks, pathname, remember, setActive, setAddress, wanted])

  return !asks || !wanted || wanted === active
}
