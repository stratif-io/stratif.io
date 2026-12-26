import {
  Follow,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Value,
} from '@stratif-io/design-system'
import { subjectsOf, written, type Shown } from '../answer'
import type { Doors } from '../hooks/useDoors'

/** Every number of an answer. */
export function AnalysisTable({ shown, doors }: { shown: Shown; doors: Doors }) {
  const { rows, by } = shown
  if (!rows.length) return null
  const [first, ...columns] = shown.columns
  const subjects = subjectsOf(shown)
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
            <TableCell className="font-medium">
              <Value icon={subjects[i].icon}>{subjects[i].name}</Value>
            </TableCell>
            {values.map((value, k) => {
              const { name, kind } = columns[k]
              const number = written(value, kind)
              return (
                <TableCell key={k} className="text-right">
                  <Follow
                    onSelect={doors(i, k + 1)}
                    label={`${subjects[i].name}, ${name}: ${number}`}
                  >
                    {number}
                  </Follow>
                </TableCell>
              )
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
