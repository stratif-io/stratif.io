import { cn } from "../../lib/utils";
import { Follow } from "../ui/follow";
import type { Told } from "../ui/story";
import { Value, type IconName } from "../ui/value";

export interface BarsProps {
  /** What the lines are: "referrer". */
  name: string;
  /** What each number is. */
  heads: string[];
  rows: {
    name: string;
    icon?: IconName;
    /** One or two of its numbers, to draw: what to compare with, then the result. */
    values: number[];
    /** All of them, as people read them. Some can take the people behind them. */
    numbers: Told[];
  }[];
  className?: string;
}

/** The wide bar, and the thin one over it. */
const BARS = ["h-2.5 bg-data/25", "h-1 bg-data-solid"];

const doorOf = (number: Told) =>
  typeof number === "string" ? undefined : number.onSelect;

/** One line for each value, with its bars and its numbers. */
export function Bars({ name, heads, rows, className }: BarsProps) {
  const highest = Math.max(...rows.flatMap(({ values }) => values)) || 1;
  const drawn = rows[0]?.values.length ?? 0;
  const bars = BARS.slice(-drawn);
  return (
    <div className={className}>
      <table className="w-full text-sm">
        <thead className="text-left align-bottom text-[12.5px] text-muted-foreground">
          <tr>
            <th scope="col" className="pb-1.5 font-normal">
              {name}
            </th>
            {heads.map((head, i) => (
              <th
                key={head}
                scope="col"
                className={cn(
                  "pb-1.5 pl-6 text-right font-normal max-desk:pl-3 desk:whitespace-nowrap",
                  head.length < 10 && "whitespace-nowrap",
                )}
              >
                {i < drawn && (
                  <i
                    aria-hidden="true"
                    className={cn(
                      "mr-1.5 inline-block w-3.5 align-middle",
                      bars[i],
                    )}
                  />
                )}
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              {/* It takes what the numbers leave, and does what the first one does. */}
              <th
                scope="row"
                onClick={doorOf(row.numbers[0])}
                className={cn(
                  "w-full max-w-0 py-2 text-left font-medium",
                  doorOf(row.numbers[0]) && "cursor-needle",
                )}
              >
                <span title={row.name} className="block truncate">
                  <Value icon={row.icon}>{row.name}</Value>
                </span>
                <span className="relative mt-1 block h-2.5">
                  {row.values.map((value, i) => (
                    <i
                      key={i}
                      className={cn(
                        "absolute left-0 top-1/2 -translate-y-1/2 transition-[width] duration-500 motion-reduce:transition-none",
                        bars[i],
                      )}
                      style={{ width: `${(100 * value) / highest}%` }}
                    />
                  ))}
                </span>
              </th>
              {row.numbers.map((number, i) => (
                <td
                  key={i}
                  className={cn(
                    "whitespace-nowrap py-2 pl-6 text-right align-bottom max-desk:pl-3",
                    i === drawn - 1
                      ? "font-semibold"
                      : "font-medium text-muted-foreground",
                  )}
                >
                  <Follow onSelect={doorOf(number)}>
                    {typeof number === "string" ? number : number.text}
                  </Follow>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
