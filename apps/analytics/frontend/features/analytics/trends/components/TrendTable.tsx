import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Value,
  cn,
} from '@stratif-io/design-system'
import { capital } from '@/lib/words'
import type { Granularity } from '@/types'
import type { Trend } from '../answer'
import type { Measure } from '../measures'

const MOST = 20 // columns. A pivot is better at more

interface TrendTableProps {
  trend: Trend
  measure: Measure
  unit: Granularity
}

/** The numbers of the figure, the latest first. */
export function TrendTable({ trend, measure, unit }: TrendTableProps) {
  const lines = trend.series[0]?.name ? trend.series.slice(0, MOST) : []
  const latestFirst = trend.names.map((name, i) => ({ name, i })).reverse()
  const said = (value: number | null) => (value === null ? '–' : measure.format(value))
  const head = 'sticky top-0 z-10 whitespace-nowrap bg-background text-right'
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={cn(head, 'left-0 z-20 text-left')}>{capital(unit)}</TableHead>
          <TableHead className={head}>All</TableHead>
          {lines.map(({ name, icon }) => (
            <TableHead key={name} className={head}>
              <Value icon={icon}>{name}</Value>
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {latestFirst.map(({ name, i }) => (
          <TableRow key={name}>
            <TableCell className="sticky left-0 whitespace-nowrap bg-background">
              {trend.ticks[i]}
              {trend.partly[i] && ' '}
              {trend.partly[i] && <span className="text-muted-foreground">{trend.partly[i]}</span>}
            </TableCell>
            <TableCell className="text-right font-semibold">{said(trend.all[i])}</TableCell>
            {lines.map((line) => (
              <TableCell key={line.name} className="text-right">
                {said(line.values[i])}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
