import { useEffect, useRef } from "react";
import {
  cn,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@stratif-io/design-system";
import { DAYS } from "./useDays";

interface Props {
  /** The title of each column, and what it says of a day. */
  columns: Record<string, (day: number) => string>;
  day: number;
  onDayChange: (day: number) => void;
}

/** Every day in numbers. It scrolls to the chosen day. */
export function DayTable({ columns, day, onDayChange }: Props) {
  const names = ["Day", ...Object.keys(columns)];
  const chosen = useRef<HTMLTableRowElement>(null);

  useEffect(() => {
    // Not scrollIntoView: it would move the page too.
    const row = chosen.current;
    const scroller = row?.closest("div");
    if (row && scroller) {
      scroller.scrollTop = row.offsetTop - scroller.clientHeight / 2;
    }
  }, [day]);

  return (
    <details className="mt-4 border-t pt-3 text-sm">
      <summary className="cursor-pointer font-medium">
        Every day in numbers
      </summary>
      <div className="mt-2 h-72 max-w-2xl [&>div]:h-full">
        <Table className="text-xs tabular-nums">
          <TableHeader className="sticky top-0 bg-background">
            <TableRow>
              {names.map((name) => (
                <TableHead
                  key={name}
                  className="h-7 px-1 text-right text-xs first:text-left"
                >
                  {name}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: DAYS + 1 }, (_, d) => {
              const isChosen = d === day;
              const values = [
                String(d),
                ...Object.values(columns).map((value) => value(d)),
              ];
              return (
                <TableRow
                  key={d}
                  ref={isChosen ? chosen : undefined}
                  aria-current={isChosen || undefined}
                  onClick={() => onDayChange(d)}
                  className={cn(
                    "cursor-pointer",
                    isChosen && "bg-accent font-semibold hover:bg-accent",
                  )}
                >
                  {values.map((value, column) => (
                    <TableCell
                      key={names[column]}
                      className="whitespace-nowrap px-1 py-1 text-right first:text-left"
                    >
                      {value}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </details>
  );
}
