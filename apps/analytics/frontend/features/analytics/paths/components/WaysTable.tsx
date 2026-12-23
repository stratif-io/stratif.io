import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  count,
} from '@stratif-io/design-system'
import { duration } from '@/lib/words'
import type { Way } from '../answer'

interface WaysTableProps {
  ways: Way[]
  onOpen: (way: Way) => void
}

/** Every way the server gave, with all its numbers. */
export function WaysTable({ ways, onOpen }: WaysTableProps) {
  const timed = ways.some(({ seconds }) => seconds !== null)
  const columns = ['Steps', 'People', 'Times', ...(timed ? ['Average time'] : [])]
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Way</TableHead>
          {columns.map((name) => (
            <TableHead key={name} className="whitespace-nowrap text-right">
              {name}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {ways.map((way) => (
          <TableRow key={way.steps.join(' > ')}>
            <TableCell className="min-w-[240px]">
              <button
                type="button"
                title="See this way as a funnel"
                onClick={() => onOpen(way)}
                className="text-left font-medium hover:underline hover:underline-offset-4"
              >
                {way.steps.join(', ')}
              </button>
            </TableCell>
            <TableCell className="text-right">{way.steps.length}</TableCell>
            <TableCell className="text-right font-semibold">{count(way.people)}</TableCell>
            <TableCell className="text-right">{count(way.times)}</TableCell>
            {timed && (
              <TableCell className="whitespace-nowrap text-right">
                {way.seconds !== null && duration(way.seconds)}
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
