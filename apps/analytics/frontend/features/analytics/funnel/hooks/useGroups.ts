import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { EVENT, usePaint, useProperties } from '@/features/question/hooks/useWarehouse'
import { propertyNamed } from '@/lib/conditions'
import { groupsOf } from '../groups'
import type { Shown } from './useFunnel'

export const BY = 'by'
export const GROUP = 'group'

/** What can separate people: something that the first step says of them. */
export function useSplits() {
  const [address] = useSearchParams()
  const properties = useProperties()
  const splits = useMemo(
    () => properties.filter(({ name }) => name !== EVENT.name && name !== 'user_id'),
    [properties]
  )
  const by = address.get(BY) || undefined
  const split = useMemo(() => (by ? propertyNamed(by, splits) : null), [by, splits])
  return { splits, split }
}

/** How far each group goes, in the answer that is on the screen. Nothing without groups. */
export function useGroups(shown: Shown) {
  const [address] = useSearchParams()
  const { splits, split } = useSplits()
  // An answer can come before we know what its property is.
  const by = useMemo(
    () => (shown?.by ? propertyNamed(shown.by, splits) : null),
    [shown?.by, splits]
  )
  usePaint(split) // the colours of the next answer, while this one is on the screen
  const paint = usePaint(by ?? split)
  const looked = address.get(GROUP)
  const groups = useMemo(() => {
    if (!by || !shown?.groups?.length) return undefined
    const { data, groups, others = null, compared = 0, apart = [] } = shown
    return groupsOf({ by, data, groups, others, compared, apart }, looked)
  }, [by, shown, looked])
  return { groups, paint }
}
