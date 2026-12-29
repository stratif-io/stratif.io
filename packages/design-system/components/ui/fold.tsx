import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "../../lib/utils";

/** What turns when something opens. */
export function Chevron({ isOpen }: { isOpen: boolean }) {
  return (
    <ChevronRight
      aria-hidden="true"
      className={cn(
        "size-3.5 shrink-0 transition-transform",
        isOpen && "rotate-90",
      )}
    />
  );
}

export interface FoldProps {
  name: string;
  /** It also opens when this becomes true, and never closes by itself. */
  startsOpen: boolean;
  className?: string;
  children: ReactNode;
}

/** A part of a list, under its name. A click opens it, or puts it away. */
export function Fold({ name, startsOpen, className, children }: FoldProps) {
  const [isOpen, setOpen] = useState(startsOpen);
  const [hadToOpen, setHadToOpen] = useState(startsOpen);
  if (startsOpen !== hadToOpen) {
    setHadToOpen(startsOpen);
    if (startsOpen) setOpen(true);
  }
  return (
    <>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
        className={cn(
          "flex min-h-7 w-full items-center gap-1.5 rounded-md px-2 text-left text-muted-foreground transition-colors hover:bg-accent",
          className,
        )}
      >
        <Chevron isOpen={isOpen} />
        <span className="truncate">{name}</span>
      </button>
      {isOpen && <div className="pl-3">{children}</div>}
    </>
  );
}
