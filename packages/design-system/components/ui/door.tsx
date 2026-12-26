import type { ReactNode } from "react";
import { isForBrowser } from "../../lib/is-for-browser";
import { cn } from "../../lib/utils";
import { Skeleton } from "./skeleton";

export interface DoorProps {
  /** What the other page is about: "Conversion". */
  about: string;
  /** What it answers, in one sentence. `null` until it is known. */
  answer: string | null;
  href: string;
  onOpen: () => void;
  /** A small figure. */
  children?: ReactNode;
  /** It answers the question before: the new one is on its way. */
  old?: boolean;
}

const FADE = "transition-opacity duration-200";
const OLD = "opacity-40";

/** Another question, already answered, and the way to its page. */
export function Door({
  about,
  answer,
  href,
  onOpen,
  children,
  old,
}: DoorProps) {
  return (
    // In a grid, the answers and the figures of the doors of a row start at the same height.
    <div className="group/door relative row-span-3 grid min-w-0 grid-rows-subgrid content-start gap-y-0">
      <a
        href={href}
        onClick={(event) => {
          if (isForBrowser(event)) return;
          event.preventDefault();
          onOpen();
        }}
        // The whole door opens, but for what has a click of its own in the figure.
        className="row-span-2 grid grid-rows-subgrid after:absolute after:inset-0"
      >
        <h2 className="text-[13.5px] font-[520] text-muted-foreground">
          {about}
        </h2>
        {answer === null ? (
          <div>
            <span className="sr-only">Asking your warehouse</span>
            <Skeleton className="mb-3.5 mt-1.5 h-[17px] w-3/4" />
          </div>
        ) : (
          <p
            className={cn(
              "mb-3.5 mt-0.5 text-balance text-[17px] font-[640] leading-tight decoration-[1.5px] underline-offset-4 [font-stretch:92%] group-hover/door:underline",
              FADE,
              old && OLD,
            )}
          >
            {answer}
          </p>
        )}
      </a>
      {answer === null ? (
        <Skeleton className="h-[155px]" />
      ) : (
        <div className={cn("min-w-0", FADE, old && OLD)}>{children}</div>
      )}
    </div>
  );
}
