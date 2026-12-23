import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
  count,
  percent,
} from '@stratif-io/design-system'
import type { Funnel } from '../answer'

const COLUMNS = [
  'People',
  'Of the step before',
  'Of the first step',
  'Stopped before it',
  'Times done',
]

/** Every number of the funnel. */
export function FunnelTable({ steps, worst }: Funnel) {
  const share = (users: number, before: number) => percent(before ? users / before : 0)
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Step</TableHead>
          {COLUMNS.map((name) => (
            <TableHead key={name} className="whitespace-nowrap text-right">
              {name}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {steps.map(({ name, users, lost, times }, k) => (
          <TableRow key={k}>
            <TableCell className="whitespace-nowrap font-medium">{name}</TableCell>
            <TableCell className="text-right font-semibold">{count(users)}</TableCell>
            <TableCell className="text-right">
              {k > 0 && share(users, steps[k - 1].users)}
            </TableCell>
            <TableCell className="text-right">{share(users, steps[0].users)}</TableCell>
            <TableCell className={cn('text-right', k === worst && 'font-semibold text-hot-ink')}>
              {k > 0 && count(lost)}
            </TableCell>
            <TableCell className="text-right">{count(times)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
