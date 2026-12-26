import {
  count,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type CrowdStage,
} from '@stratif-io/design-system'

interface LoyaltyTableProps {
  stages: CrowdStage[]
  /** The last day, in short. */
  last: string
  window: number
}

/** Every number of the figure, on the last day. */
export function LoyaltyTable({ stages, last, window }: LoyaltyTableProps) {
  const names = ['People', `Here on ${last}`, 'Away', `Gone for ${window} days or more`]
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Came on</TableHead>
          {names.map((name) => (
            <TableHead key={name} className="whitespace-nowrap text-right">
              {name}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {stages.map(({ name, total: { here, away, gone } }) => (
          <TableRow key={name}>
            <TableCell className="whitespace-nowrap font-medium">{name}</TableCell>
            {[here + away + gone, here, away, gone].map((value, i) => (
              <TableCell key={i} className="text-right">
                {count(value)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
