import { describe, expect, it } from 'vitest'
import { dedent, firstQuery, limited } from '../sql'

describe('the limit', () => {
  it('is added to a query that has none', () => {
    expect(limited('SELECT * FROM events')).toBe('SELECT * FROM events\nLIMIT 1000')
  })

  it('comes before the semicolon, not after', () => {
    expect(limited('SELECT * FROM events;\n')).toBe('SELECT * FROM events\nLIMIT 1000')
  })

  it('leaves a query that has its own', () => {
    expect(limited('select 1 limit 10')).toBe('select 1 limit 10')
  })

  it('looks at the whole query, not at one of its parts', () => {
    const sql = 'WITH few AS (SELECT * FROM (events) LIMIT 10) SELECT * FROM few, events'
    expect(limited(sql)).toBe(`${sql}\nLIMIT 1000`)
  })

  it('is not a word in a text or in a comment', () => {
    const sql = "SELECT 'no limit' -- without limit"
    expect(limited(sql)).toBe(`${sql}\nLIMIT 1000`)
  })

  it('has no meaning for anything else than a query', () => {
    expect(limited('DESCRIBE events')).toBe('DESCRIBE events')
  })
})

describe('the first query', () => {
  it('counts the events of the period', () => {
    expect(firstQuery({ start_date: '2026-09-14', end_date: '2026-12-13' })).toBe(
      `SELECT event_name,
       COUNT(*) AS count_events,
       COUNT(DISTINCT user_id) AS unique_users
FROM events
WHERE timestamp >= '2026-09-14 00:00:00' AND timestamp <= '2026-12-13 23:59:59'
GROUP BY event_name
ORDER BY count_events DESC`
    )
  })

  it('takes the hours of the period, when it has some', () => {
    const sql = firstQuery({ start_date: '2026-12-13T08:00:00', end_date: '2026-12-13T09:30:00' })
    expect(sql).toContain(
      "WHERE timestamp >= '2026-12-13 08:00:00' AND timestamp <= '2026-12-13 09:30:00'\n"
    )
  })

  it('counts them all when there is no period', () => {
    expect(firstQuery({})).toContain('FROM events\nGROUP BY event_name')
  })
})

describe('the query of a page', () => {
  it('loses the margin it has in the code of the server', () => {
    const sql = '\n        SELECT plan\n        FROM (\n            events\n        )\n    '
    expect(dedent(sql)).toBe('SELECT plan\nFROM (\n    events\n)')
  })
})
