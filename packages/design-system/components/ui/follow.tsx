import type { ReactNode } from "react";
import { FOLLOW } from "../../lib/sew";
import { cn } from "../../lib/utils";

export interface FollowProps {
  /** Nothing when nobody is behind it: it is only a number then. */
  onSelect?: () => void;
  /** What it is, for those who do not see where it is. */
  label?: string;
  children: ReactNode;
  className?: string;
}

/** A number of a figure or of a table, that opens the thread of its people. */
export function Follow({ onSelect, label, children, className }: FollowProps) {
  if (!onSelect) return <>{children}</>;
  return (
    <button
      type="button"
      title={FOLLOW}
      aria-label={label}
      onClick={onSelect}
      className={cn(
        "cursor-needle decoration-[1.5px] underline-offset-4 hover:underline",
        className,
      )}
    >
      {children}
    </button>
  );
}
