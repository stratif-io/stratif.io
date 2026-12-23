import { screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { openPage } from '@/test/app'
import { useSqlWords } from '../useSqlWords'

afterEach(() => vi.useRealTimers())

it('finds in a query what the question put there', async () => {
  const Probe = () => <output>{JSON.stringify(useSqlWords({ Unit: ["'week'"] }))}</output>
  openPage(<Probe />, "/trends?from=2026-09-14T09:30&to=2026-12-13&f_country=FR|DE&f_plan=L'offre")
  const said = await screen.findByText((text) => text.includes('Plan'))
  expect(JSON.parse(said.textContent!)).toEqual({
    Unit: ["'week'"],
    Period: ["'2026-09-14 09:30:00'", "'2026-12-13 23:59:59'"],
    Country: ["'FR'", "'DE'"],
    Device: [],
    Plan: ["'L''offre'"],
  })
})
