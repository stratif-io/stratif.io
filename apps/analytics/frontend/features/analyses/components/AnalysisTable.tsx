import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@stratif-io/design-system'
import { namesOf, written, type Shown } from '../answer'

/** Every number of an answer. */
export function AnalysisTable({ shown }: { shown: Shown }) {
  const { rows, by } = shown
  if (!rows.length) return null
  const [first, ...columns] = shown.columns
  const names = namesOf(shown)
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>{by?.label ?? first.name}</TableHead>
          {columns.map(({ name }) => (
            <TableHead key={name} className="whitespace-nowrap text-right">
              {name}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(([, ...values], i) => (
          <TableRow key={i}>
            <TableCell className="font-medium">{names[i]}</TableCell>
            {values.map((value, k) => (
              <TableCell key={k} className="text-right">
                {written(value, columns[k].kind)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
