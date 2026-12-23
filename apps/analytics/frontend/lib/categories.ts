import categories from '@/config/dimension-categories.json'
import type { DimensionOption } from '@/types'

/** The category chosen for a property, or the one its name suggests. The last one takes the rest. */
export const categoryOf = ({ value, category }: Pick<DimensionOption, 'value' | 'category'>) =>
  categories.find(({ id, patterns }) =>
    category ? id === category : patterns.some((pattern) => new RegExp(pattern, 'i').test(value))
  )?.id ?? 'other'
