import type { BeadsProps } from '@stratif-io/design-system'
import { subjectsOf, type Shown } from './answer'
import type { Doors } from './hooks/useDoors'

/** A pack for each row: its first number is everybody, the next ones are what they did. */
export function beadsOf(shown: Shown, doors: Doors): BeadsProps {
  const { columns, rows, has_rest: hasRest } = shown
  const parts = columns.flatMap(({ name, kind }, at) =>
    at > 1 && kind === 'number' ? { name, at } : []
  )
  const countsOf = (row: Shown['rows'][number]) => parts.map(({ at }) => Number(row[at]))
  const named = hasRest ? rows.slice(0, -1) : rows
  const subjects = subjectsOf(shown)
  return {
    kinds: parts.map(({ name }) => name.charAt(0).toLowerCase() + name.slice(1)),
    packs: named.map((row, i) => ({
      ...subjects[i],
      counts: countsOf(row),
      onSelect: doors(i, 1),
    })),
    rest: hasRest ? countsOf(rows[rows.length - 1]) : undefined,
  }
}
