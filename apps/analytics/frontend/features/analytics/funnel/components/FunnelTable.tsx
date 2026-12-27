import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
  count,
} from '@stratif-io/design-system'
import { countsOf, goingOf, shareOf, type Funnel } from '../answer'

const COLUMNS = [
  'People',
  'Of the step before',
  'Of the first step',
  'Stopped before it',
  'Times done',
]

/** Every number of the funnel. */
export function FunnelTable({ steps, worst }: Funnel) {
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
        {countsOf(steps, goingOf(steps)).map(({ name, users, of, step }, k) => {
          const { lost, times, optional } = steps[step ?? 0]
          return (
            <TableRow key={k}>
              <TableCell className="whitespace-nowrap font-medium">{name}</TableCell>
              <TableCell className="text-right font-semibold">{count(users)}</TableCell>
              <TableCell className="text-right">{k > 0 && shareOf(users, of)}</TableCell>
              <TableCell className="text-right">{shareOf(users, steps[0].users)}</TableCell>
              <TableCell
                className={cn('text-right', step === worst && 'font-semibold text-hot-ink')}
              >
                {k > 0 && step !== undefined && !optional && count(lost)}
              </TableCell>
              <TableCell className="text-right">{step !== undefined && count(times)}</TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
