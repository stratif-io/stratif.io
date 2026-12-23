import { useCallback, useEffect, useRef } from 'react'

/**
 * Saves a little after the last change, or at once when the page is left. Whatever waits is
 * replaced by the next change: only the last one is saved.
 */
export function useAutosave(delay: number) {
  const waiting = useRef<{ save: () => void; timer: ReturnType<typeof setTimeout> }>()

  const forget = useCallback(() => {
    clearTimeout(waiting.current?.timer)
    waiting.current = undefined
  }, [])

  const now = useCallback(() => {
    const save = waiting.current?.save
    forget()
    save?.()
  }, [forget])

  const later = useCallback(
    (save: () => void) => {
      forget()
      waiting.current = { save, timer: setTimeout(now, delay) }
    },
    [delay, forget, now]
  )

  useEffect(() => now, [now])
  return { later, forget }
}
