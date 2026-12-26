import { count } from "../../lib/format";
import { Value, type IconName } from "../ui/value";

export interface RanksProps {
  /** The highest first. */
  rows: { name: string; value: number; icon?: IconName }[];
  className?: string;
}

/** The first ones of a list, each against the very first. */
export function Ranks({ rows, className }: RanksProps) {
  return (
    <ul className={className}>
      {rows.map(({ name, value, icon }) => (
        <li
          key={name}
          className="relative flex justify-between gap-3 pb-[11px] text-[13.5px] font-[520]"
        >
          <span className="truncate">
            <Value icon={icon}>{name}</Value>
          </span>
          <span className="text-muted-foreground">{count(value)}</span>
          <i
            aria-hidden="true"
            className="absolute bottom-[5px] left-0 h-1 bg-data"
            style={{ width: `${(100 * value) / rows[0].value}%` }}
          />
        </li>
      ))}
    </ul>
  );
}
