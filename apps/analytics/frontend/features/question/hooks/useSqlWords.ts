import type { SqlWords } from '@stratif-io/design-system'
import { conditionsOf } from '@/lib/conditions'
import { capital } from '@/lib/words'
import { useScope } from './useScope'
import { useProperties } from './useWarehouse'

/** A value, the way the server writes it in a query. */
export const literal = (text: string) => `'${text.replace(/'/g, "''")}'`

/** The same for a date, when there is one. */
export const moment = (date: string | undefined, hour: string) =>
  date ? [literal(date.includes('T') ? date.replace('T', ' ') : `${date} ${hour}`)] : []

/** What the period and the conditions of the question look like in the query. */
export function useSqlWords(words: SqlWords): SqlWords {
  const { asked, filters } = useScope()
  const properties = useProperties()
  return {
    ...words,
    Period: [...moment(asked.start_date, '00:00:00'), ...moment(asked.end_date, '23:59:59')],
    ...Object.fromEntries(
      conditionsOf(properties, filters).map(({ property, values }) => [
        capital(property.label),
        values.map(literal),
      ])
    ),
  }
}
