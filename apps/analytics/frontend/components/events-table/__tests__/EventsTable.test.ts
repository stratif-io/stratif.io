import { expect, it } from 'vitest'
import { buildDimCols, defaultVisibility } from '../EventsTable'

const country = { id: 'p1', name: 'country', path: 'context.country', type: 'string' as const }
const city = { id: 'p2', name: 'city', path: 'context.city', type: 'string' as const }

it.each([
  ['its id', { ref: 'p1', field: '' }],
  ['its path (older configs)', { ref: '', field: 'context.country' }],
  ['its name (older configs)', { ref: '', field: 'country' }],
])('shows a property filtered by %s once, and by default', (_, target) => {
  const filter = { ...target, label: 'Country', icon: 'globe' }
  const columns = buildDimCols([filter], [country, city])
  expect(columns.map((c) => c.id)).toEqual(['country', 'city'])
  expect(defaultVisibility(columns, [filter], [country, city])).toEqual({
    country: true,
    city: false,
  })
})
