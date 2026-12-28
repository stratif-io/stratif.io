import { useState } from 'react'
import type { Direction } from '@stratif-io/design-system'

const PLACE = 'stratifio_rings'

const read = () => (localStorage.getItem(PLACE) as Direction | null) ?? undefined

/** The way that the steps go, as it was chosen in this browser. Without a choice, as they fit. */
export function useDirection() {
  const [direction, setDirection] = useState(read)
  const choose = (next?: Direction) => {
    if (next) localStorage.setItem(PLACE, next)
    else localStorage.removeItem(PLACE)
    setDirection(next)
  }
  return [direction, choose] as const
}
