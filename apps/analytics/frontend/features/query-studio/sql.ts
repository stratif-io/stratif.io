import type { Asked } from '@/features/question/hooks/useScope'
import { moment } from '@/features/question/hooks/useSqlWords'

export const MOST = 1000 // rows

/** What the query says by itself: without its comments, its texts and its parts. */
function outline(sql: string): string {
  let whole = sql.replace(/--.*$|\/\*[^]*?\*\/|'[^']*'/gm, ' ')
  let before
  do {
    before = whole
    whole = whole.replace(/\([^()]*\)/g, ' ')
  } while (whole !== before)
  return whole.trim()
}

/** The same query, for at most a thousand rows unless it says how many. */
export function limited(sql: string): string {
  const query = sql.replace(/[;\s]+$/, '')
  const said = outline(query)
  const isQuestion = /^(select|with)\b/i.test(said) || said === ''
  return isQuestion && !/\b(limit|fetch)\b/i.test(said) ? `${query}\nLIMIT ${MOST}` : query
}

/** The queries of the server have the margin of its code. */
export function dedent(sql: string): string {
  const lines = sql.replace(/^\s*\n|\s+$/g, '').split('\n')
  const margins = lines.filter((line) => line.trim()).map((line) => line.search(/\S/))
  return lines.map((line) => line.slice(Math.min(...margins))).join('\n')
}

/**
 * A query to start from. Every connection has a table `events` with these names, whatever the
 * warehouse calls them: the server sees to it.
 */
export function firstQuery({
  start_date,
  end_date,
}: Pick<Asked, 'start_date' | 'end_date'>): string {
  const when = [
    ...moment(start_date, '00:00:00').map((from) => `timestamp >= ${from}`),
    ...moment(end_date, '23:59:59').map((to) => `timestamp <= ${to}`),
  ]
  return [
    'SELECT event_name,',
    '       COUNT(*) AS count_events,',
    '       COUNT(DISTINCT user_id) AS unique_users',
    'FROM events',
    ...(when.length ? [`WHERE ${when.join(' AND ')}`] : []),
    'GROUP BY event_name',
    'ORDER BY count_events DESC',
  ].join('\n')
}
