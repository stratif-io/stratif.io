import categories from '@/config/dimension-categories.json'

export const CATEGORIES: { id: string; label: string; icon: string }[] = categories
/** Where a property goes when nobody chose, and nothing in its name tells. */
export const OTHER = 'other'

/** Kept with each filter: an older version of the app may still show it. */
export const iconOf = (id: string) =>
  CATEGORIES.find((category) => category.id === id)?.icon ?? 'MoreHorizontal'
