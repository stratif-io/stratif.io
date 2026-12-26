import { useState } from 'react'
import {
  SortHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Value,
  cn,
} from '@stratif-io/design-system'
import { Pagination } from '@/components/shared/Pagination'
import type { Head, Line, Pivot } from '../answer'

const PAGE = 100 // rows

interface PivotTableProps extends Pick<Pivot, 'heads' | 'total'> {
  lines: Line[]
  /** The column the lines go by: "-count_events". */
  sort: string | null
  onSort: (sort: string) => void
}

/** The numbers of a pivot, the ones for everything first. */
export function PivotTable({ heads, total, lines, sort, onSort }: PivotTableProps) {
  const [page, setPage] = useState(1)
  const first = (page - 1) * PAGE
  const names = heads.filter(({ measure }) => !measure)
  const groups = groupsOf(heads)
  const all = { names: names.map((_, i) => (i === 0 ? 'All' : '')), icons: [], numbers: total }

  const line = (
    { names, icons, numbers }: Pick<Line, 'names' | 'icons' | 'numbers'>,
    before?: Line
  ) => [
    ...names.map((name, i) => (
      <TableCell
        key={heads[i].key}
        className={cn(
          'whitespace-nowrap',
          i === 0 && 'sticky left-0 bg-background',
          // The rows of the same week say it once.
          i < names.length - 1 && before?.names[i] === name && 'text-faint'
        )}
      >
        <Value icon={icons[i]}>{name}</Value>
      </TableCell>
    )),
    ...numbers.map((number, i) => {
      const { key, measure } = heads[names.length + i]
      return (
        <TableCell key={key} className="whitespace-nowrap text-right">
          {number === null ? '–' : measure!.format(number)}
        </TableCell>
      )
    }),
  ]

  return (
    <div className="flex flex-col">
      <div className="relative min-h-0 flex-1 desk:*:absolute desk:*:inset-0">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-background">
            {groups && (
              <TableRow className="border-0 hover:bg-transparent">
                {names.map((head, i) => (
                  <ColumnHead
                    key={head.key}
                    {...{ head, sort, onSort }}
                    rowSpan={2}
                    isFirst={i === 0}
                  />
                ))}
                {groups.map(({ key, name, icon, size }) => (
                  <TableHead
                    key={key}
                    colSpan={size}
                    className="h-7 whitespace-nowrap text-right font-medium text-foreground"
                  >
                    <Value icon={icon}>{name}</Value>
                  </TableHead>
                ))}
              </TableRow>
            )}
            <TableRow className="hover:bg-transparent">
              {(groups ? heads.slice(names.length) : heads).map((head, i) => (
                <ColumnHead
                  key={head.key}
                  {...{ head, sort, onSort }}
                  isFirst={i === 0 && !head.measure}
                />
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow className="font-semibold">{line(all)}</TableRow>
            {lines.slice(first, first + PAGE).map((one, i) => (
              <TableRow key={first + i}>{line(one, lines[first + i - 1])}</TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {lines.length > PAGE && (
        <Pagination
          page={page}
          size={PAGE}
          total={lines.length}
          onPage={setPage}
          className="mt-2"
        />
      )}
    </div>
  )
}

/** The columns that have several numbers, if any. */
function groupsOf(heads: Head[]) {
  const size = new Set(heads.map(({ measure }) => measure).filter(Boolean)).size
  const firsts = heads.filter(({ group }, i) => group && (i === 0 || heads[i - 1].group !== group))
  return firsts.length
    ? firsts.map(({ key, group, icon }) => ({ key, name: group!, icon, size }))
    : null
}

interface ColumnHeadProps extends Pick<PivotTableProps, 'sort' | 'onSort'> {
  head: Head
  rowSpan?: number
  isFirst: boolean
}

function ColumnHead({
  head: { key, name, icon, group, measure },
  sort,
  onSort,
  rowSpan,
  isFirst,
}: ColumnHeadProps) {
  const sorted = sort === key ? 'asc' : sort === `-${key}` ? 'desc' : undefined
  // The highest number first, and the first name of the alphabet.
  const natural = measure ? `-${key}` : key
  const opposite = sorted === 'desc' ? key : `-${key}`
  return (
    <SortHead
      sorted={sorted}
      onSort={() => onSort(sorted ? opposite : natural)}
      isNumber={Boolean(measure)}
      rowSpan={rowSpan}
      className={cn(isFirst && 'sticky left-0 z-10 bg-background', rowSpan && 'pb-1 align-bottom')}
    >
      <Value icon={group ? undefined : icon}>{name}</Value>
    </SortHead>
  )
}
