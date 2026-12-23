import { expect, it } from 'vitest'
import { csvOf } from '../csv'

it('puts quotes around what would break a line', () => {
  expect(
    csvOf([
      ['Country', 'Events'],
      ['Korea, South', 12],
      ['The "Free" plan\nof 2025', null],
    ])
  ).toBe('Country,Events\n"Korea, South",12\n"The ""Free"" plan\nof 2025",')
})
