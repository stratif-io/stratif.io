import { useState } from 'react'
import { useScope } from '@/features/question/hooks/useScope'
import { MEASURES } from '../measures'

const inOrder = (keys: string[]) =>
  MEASURES.map(({ key }) => key as string).filter((key) => keys.includes(key))

const USUAL = inOrder([
  'unique_users',
  'total_events',
  'total_sessions',
  'avg_session_duration_sec',
  'dau_mau_ratio',
])
// Every connection was given this list before the page had tabs: nobody picked it.
const GIVEN =
  'total_events,unique_users,total_sessions,avg_session_duration_sec,new_users,returning_users,dau_mau_ratio'

function read(place: string): string[] {
  try {
    const keys: string[] = JSON.parse(localStorage.getItem(place) ?? '')
    const known = inOrder(keys)
    return known.length && keys.join() !== GIVEN ? known : USUAL
  } catch {
    return USUAL
  }
}

/** The measures of the first page, picked for each connection. */
export function usePicked() {
  const { connection } = useScope()
  const place = `stratifio_pinned_metrics_${connection}`
  const [picks, setPicks] = useState<Record<string, string[]>>({}) // of this visit
  const keys = picks[place] ?? read(place)

  const pick = (next: string[]) => {
    localStorage.setItem(place, JSON.stringify(next))
    setPicks({ ...picks, [place]: next })
  }
  return {
    isPicked: (key: string) => keys.includes(key),
    isUsual: keys.join() === USUAL.join(),
    toggle: (key: string) => {
      const others = keys.filter((one) => one !== key)
      const next = keys.includes(key) ? others : inOrder([...keys, key])
      if (next.length) pick(next) // one of them always stays
    },
    reset: () => pick(USUAL),
  }
}

export type Picked = ReturnType<typeof usePicked>
