import { expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { ENGINES } from '@/features/connections/engines'
import { DbLogo } from '../DbLogo'

const drawn = (dbType: string) => render(<DbLogo dbType={dbType} />).container.innerHTML

it.each(ENGINES)('$label has a logo of its own', ({ value }) => {
  expect(drawn(value)).toContain('<svg')
  expect(drawn(value)).not.toBe(drawn('a database that nobody knows'))
})
