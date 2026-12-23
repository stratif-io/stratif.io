import { useState } from 'react'
import { useScope } from '@/features/question/hooks/useScope'
import { useProperties } from '@/features/question/hooks/useWarehouse'
import { FIRST, columnsOf, usualColumns } from '../columns'

const [TIME] = FIRST // always there: the page is about the last events

function read(place: string): string[] | null {
  try {
    return JSON.parse(localStorage.getItem(place) ?? '')
  } catch {
    return null
  }
}

/** The columns of the table, picked for each connection. */
export function useColumns() {
  const { connection } = useScope()
  const properties = useProperties()
  const place = `stratifio_events_columns_${connection}`
  const [picks, setPicks] = useState<Record<string, string[]>>({}) // of this visit

  const picked = picks[place] ?? read(place) ?? usualColumns(properties)
  const all = columnsOf(properties)
  const isShown = (column: string) => column === TIME || picked.includes(column)
  const toggle = (column: string) => {
    const next = all.filter((one) => isShown(one) !== (one === column))
    localStorage.setItem(place, JSON.stringify(next))
    setPicks({ ...picks, [place]: next })
  }
  return {
    properties,
    columns: all.filter(isShown),
    choices: all.filter((column) => column !== TIME),
    isShown,
    toggle,
  }
}

export type Columns = ReturnType<typeof useColumns>
