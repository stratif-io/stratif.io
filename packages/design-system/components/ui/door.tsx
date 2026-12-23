import type { ReactNode } from "react";
import { isForBrowser } from "../../lib/is-for-browser";
import { cn } from "../../lib/utils";
import { Skeleton } from "./skeleton";

export interface DoorProps {
  /** What the other page is about: "Where do they stop?" */
  question: string;
  /** Its answer, in one sentence. `null` until it is known. */
  answer: string | null;
  href: string;
  onOpen: () => void;
  /** A small figure. */
  children?: ReactNode;
  /** It answers the question before: the new one is on its way. */
  old?: boolean;
}

/** Another question, already answered, and the way to its page. */
export function Door({
  question,
  answer,
  href,
  onOpen,
  children,
  old,
}: DoorProps) {
  return (
    <a
      href={href}
      onClick={(event) => {
        if (isForBrowser(event)) return;
        event.preventDefault();
        onOpen();
      }}
      className="group/door block min-w-0"
    >
      <h2 className="text-[13.5px] font-[520] text-muted-foreground">
        {question}
      </h2>
      {answer === null ? (
        <>
          <span className="sr-only">Asking your warehouse</span>
          <Skeleton className="mb-3.5 mt-1.5 h-[17px] w-3/4" />
          <Skeleton className="h-[155px]" />
        </>
      ) : (
        <div
          className={cn("transition-opacity duration-200", old && "opacity-40")}
        >
          <p className="mb-3.5 mt-0.5 text-balance text-[17px] font-[640] leading-tight decoration-[1.5px] underline-offset-4 [font-stretch:92%] group-hover/door:underline">
            {answer}
          </p>
          {children}
        </div>
      )}
    </a>
  );
}
