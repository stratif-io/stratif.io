import type { ThHTMLAttributes } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "../../lib/utils";
import { TableHead } from "./table";

export interface SortHeadProps extends ThHTMLAttributes<HTMLTableCellElement> {
  /** The way its column is sorted now, if it is. */
  sorted?: "asc" | "desc";
  onSort: () => void;
  /** Numbers are on the right, and so is their name. */
  isNumber?: boolean;
}

/** The name of a column. A click puts the lines in its order. */
export function SortHead({
  sorted,
  onSort,
  isNumber = false,
  className,
  children,
  ...props
}: SortHeadProps) {
  const Arrow = sorted === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead
      aria-sort={sorted ? `${sorted}ending` : "none"}
      className={cn("whitespace-nowrap", isNumber && "text-right", className)}
      {...props}
    >
      <button
        type="button"
        onClick={onSort}
        className={cn(
          "group/sort inline-flex h-7 items-center gap-1 transition-colors hover:text-foreground",
          isNumber && "flex-row-reverse",
          sorted && "font-medium text-foreground",
        )}
      >
        {children}
        <Arrow
          aria-hidden="true"
          className={cn(
            "size-3 transition-opacity",
            !sorted && "opacity-0 group-hover/sort:opacity-100",
          )}
        />
      </button>
    </TableHead>
  );
}
