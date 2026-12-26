import { count } from "../../lib/format";
import { FOLLOW } from "../../lib/sew";
import { cn } from "../../lib/utils";
import { Value, type IconName } from "../ui/value";

export interface RanksProps {
  /** The highest first. */
  rows: { name: string; value: number; icon?: IconName }[];
  /** Takes the people of a row. */
  onSelect?: (name: string) => void;
  className?: string;
}

const ROW =
  "relative flex w-full justify-between gap-3 pb-[11px] text-left text-[13.5px] font-[520]";

/** The first ones of a list, each against the very first. */
export function Ranks({ rows, onSelect, className }: RanksProps) {
  return (
    <ul className={className}>
      {rows.map(({ name, value, icon }) => {
        const row = (
          <>
            <span className="truncate">
              <Value icon={icon}>{name}</Value>
            </span>
            <span className="text-muted-foreground">{count(value)}</span>
            <i
              aria-hidden="true"
              className="absolute bottom-[5px] left-0 h-1 bg-data"
              style={{ width: `${(100 * value) / rows[0].value}%` }}
            />
          </>
        );
        return (
          <li key={name} className={onSelect ? undefined : ROW}>
            {onSelect ? (
              <button
                type="button"
                title={FOLLOW}
                onClick={() => onSelect(name)}
                className={cn(
                  ROW,
                  // Over the door that it can be in.
                  "z-[1] cursor-needle decoration-[1.5px] underline-offset-4 hover:underline",
                )}
              >
                {row}
              </button>
            ) : (
              row
            )}
          </li>
        );
      })}
    </ul>
  );
}
