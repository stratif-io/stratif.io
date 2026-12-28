import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Value,
  count,
} from '@stratif-io/design-system'
import { iconOf } from '@/lib/icons'
import { capital, counted } from '@/lib/words'
import { countsOf, goingOf, shareOf, type Funnel } from '../answer'
import type { Groups } from '../groups'

interface Props extends Pick<Groups, 'by' | 'groups' | 'rest'> {
  steps: Funnel['steps']
}

/** How many people of each group did each step, with their share of the step before. */
export function GroupTable({ by, steps, groups, rest }: Props) {
  const rows = [
    { name: 'Everybody', going: goingOf(steps) },
    ...groups.map(({ name, value, ...going }) => ({ name, going, icon: iconOf(by, value) })),
    ...(rest ? [{ name: counted(rest.groups, 'other'), going: rest }] : []),
  ].map(({ going, ...row }) => ({ ...row, counts: countsOf(steps, going) }))
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>{capital(by.label)}</TableHead>
          {rows[0].counts.map(({ name }, k) => (
            <TableHead key={k} className="whitespace-nowrap text-right">
              {name}
            </TableHead>
          ))}
          <TableHead className="whitespace-nowrap text-right">All the way</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ name, counts, ...row }) => (
          <TableRow key={name}>
            <TableCell className="whitespace-nowrap font-medium">
              <Value icon={'icon' in row ? row.icon : undefined}>{name}</Value>
            </TableCell>
            {counts.map(({ users, of }, k) => (
              <TableCell key={k} className="whitespace-nowrap text-right font-semibold">
                {count(users)}
                {k > 0 && ' '}
                {k > 0 && (
                  <span className="font-normal text-muted-foreground">{shareOf(users, of)}</span>
                )}
              </TableCell>
            ))}
            <TableCell className="text-right">
              {shareOf(counts[counts.length - 1].users, counts[0].users)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
