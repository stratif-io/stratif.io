import { count } from "../../lib/format";
import { heat } from "../../lib/tones";
import { useBox } from "../../lib/use-box";
import { cn } from "../../lib/utils";

export interface Cohort {
  /** When these people arrived: "Nov 2". */
  label: string;
  size: number;
  /** Share of them who came back in unit 1, 2, 3… `null` when it is not over. */
  shares: (number | null)[];
}

export interface CohortsProps {
  rows: Cohort[];
  /** "week", "day", "month"… */
  unit: string;
  /** The row from which things change, or -1. */
  turn: number;
  className?: string;
}

const capital = (word: string) => word[0].toUpperCase() + word.slice(1);
const unitsOf = (rows: Cohort[]) =>
  Math.max(0, ...rows.map((row) => row.shares.length));

/** Colours go from the lowest share of the table to the highest. */
function shades(rows: Cohort[]) {
  const all = rows
    .flatMap((row) => row.shares)
    .filter((share) => share !== null);
  const low = Math.min(0.1, ...all);
  const high = Math.max(0.2, ...all);
  return (share: number) => {
    const { fill, ink } = heat((share - low) / (high - low));
    return { background: fill, color: ink };
  };
}

/** Who came back, by the moment people arrived. */
export function Cohorts({ rows, unit, turn, className }: CohortsProps) {
  const { ref, height } = useBox<HTMLDivElement>();
  const units = unitsOf(rows);
  const shade = shades(rows);
  const row = Math.min(46, Math.max(28, (height - 28) / rows.length - 2));

  return (
    <div
      ref={ref}
      className={cn(
        // The mark of the change stands in the margin.
        "-ml-3.5 h-full min-w-0 overflow-x-auto max-desk:-mr-4 max-desk:h-auto max-desk:pr-4",
        className,
      )}
    >
      <table
        className="w-full table-fixed border-separate border-spacing-0.5"
        style={{ minWidth: 212 + units * 36 }}
      >
        <thead>
          <tr className="text-[12.5px] text-faint">
            <th className="sticky left-0 w-[150px] bg-background pb-1.5 pl-3 text-left font-medium max-desk:w-[84px]">
              <span className="max-desk:sr-only">Arrived the </span>
              <span className="max-desk:inline-block max-desk:first-letter:uppercase">
                {unit} of
              </span>
            </th>
            <th className="w-[62px] pb-1.5 pr-3.5 text-right font-medium">
              People
            </th>
            {Array.from({ length: units }, (_, i) => (
              <th
                key={i}
                className="whitespace-nowrap pb-1.5 text-center font-medium"
              >
                {i ? i + 1 : `${capital(unit)} 1`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cohort, k) => (
            <tr key={cohort.label} style={{ height: row }}>
              <th
                scope="row"
                data-turn={k === turn}
                className="sticky left-0 whitespace-nowrap bg-background pl-3 text-left text-sm font-[560] before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-sm data-[turn=true]:before:bg-hot max-desk:before:inset-y-1"
              >
                {cohort.label}
              </th>
              <td className="pr-3.5 text-right text-sm text-muted-foreground">
                {count(cohort.size)}
              </td>
              {Array.from({ length: units }, (_, i) => {
                const share = cohort.shares[i] ?? null;
                return share === null ? (
                  <td key={i} />
                ) : (
                  <td
                    key={i}
                    title={`${count(share * cohort.size)} of ${count(cohort.size)}`}
                    className="rounded-[3px] text-center text-sm font-[560]"
                    style={shade(share)}
                  >
                    {Math.round(100 * share)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const ENOUGH = 8; // with more units than that, the 4 would touch the first one

/** The shape of the same table, for a page that shows several figures. */
export function MiniCohorts({ rows, unit, turn, className }: CohortsProps) {
  const units = unitsOf(rows);
  const shade = shades(rows);
  return (
    <div
      role="img"
      aria-label={`Who came back, ${unit} after ${unit}`}
      className={cn("min-w-0", className)}
    >
      <table
        aria-hidden="true"
        className="w-full table-fixed border-separate border-spacing-0.5"
      >
        <thead>
          <tr className="whitespace-nowrap text-left text-xs leading-none text-faint [&>th]:p-0 [&>th]:pb-0.5 [&>th]:font-normal">
            <th className="w-[52px]" />
            {Array.from({ length: units }, (_, i) => (
              <th key={i} className={cn(i > 0 && "text-center")}>
                {i === 0 && `${capital(unit)} 1`}
                {(i + 1) % 4 === 0 && (i > 3 || units <= ENOUGH) && i + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cohort, k) => (
            <tr key={cohort.label} className="h-[9px]">
              <th
                className={cn(
                  "whitespace-nowrap p-0 text-left text-xs leading-[9px]",
                  k === turn
                    ? "font-[640] text-foreground"
                    : "font-normal text-faint",
                )}
              >
                {k === 0 || k === turn ? cohort.label : ""}
              </th>
              {Array.from({ length: units }, (_, i) => {
                const share = cohort.shares[i] ?? null;
                return (
                  <td
                    key={i}
                    className="rounded-[1.5px] p-0"
                    style={share === null ? undefined : shade(share)}
                  />
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
