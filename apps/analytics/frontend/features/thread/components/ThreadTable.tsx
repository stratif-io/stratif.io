import {
  count,
  percent,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@stratif-io/design-system'
import { saidLine } from '@/lib/thread'
import { useLine } from '../hooks/useLine'
import { useAbout, useThread } from '../hooks/useThread'

const HEADS = ['People', 'Of the line above', 'Of everybody']

/** Every line in a few words, and its numbers. */
export function ThreadTable() {
  const { thread } = useThread()
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Who</TableHead>
          {HEADS.map((name) => (
            <TableHead key={name} className="whitespace-nowrap text-right">
              {name}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {[null, ...thread].map((_, length) => (
          <Row key={length} length={length} />
        ))}
      </TableBody>
    </Table>
  )
}

function Row({ length }: { length: number }) {
  const { thread } = useThread()
  const stitches = thread.slice(0, length)
  const { people, above } = useLine(stitches)
  const { people: everybody } = useLine([])
  const share = (all: number | null) => (people !== null && all ? percent(people / all) : '')
  return (
    <TableRow>
      <TableCell className="font-medium">{saidLine(stitches, people ?? 0, useAbout())}</TableCell>
      {[people === null ? '' : count(people), share(above), share(everybody)].map((text, i) => (
        <TableCell key={i} className="text-right">
          {text}
        </TableCell>
      ))}
    </TableRow>
  )
}
