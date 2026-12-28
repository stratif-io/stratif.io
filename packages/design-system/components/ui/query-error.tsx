import { cn } from "../../lib/utils";
import { isTimeoutError } from "../../lib/api/semaphore";
import { TYPOGRAPHY } from "../../lib/constants";
import { Button } from "./button";

interface QueryErrorProps {
  error: Error | null | unknown;
  title?: string;
  className?: string;
  onRetry?: () => void;
  /** Where to repair it. */
  next?: { label: string; onSelect: () => void };
  /** The limit set on the connection, to name it when it was reached. */
  timeoutSeconds?: number;
}

function reason(error: unknown, timeoutSeconds?: number) {
  if (isTimeoutError(error))
    return `No answer came in ${
      timeoutSeconds ? `${timeoutSeconds} seconds` : "time"
    }, so this page stopped waiting. A shorter period, or fewer conditions, will be faster.`;
  if (error instanceof Error) return error.message;
  return "The server did not say why.";
}

/** In place of a figure that could not be drawn. */
export function QueryError({
  error,
  title = "This question has no answer",
  className,
  onRetry,
  next,
  timeoutSeconds,
}: QueryErrorProps) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className={cn("flex flex-col items-start gap-2 py-4", className)}
    >
      <h2 className={TYPOGRAPHY.sectionTitle}>{title}</h2>
      <p className="max-w-[72ch] whitespace-pre-wrap break-words text-muted-foreground">
        {reason(error, timeoutSeconds)}
      </p>
      {(onRetry || next) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {onRetry && (
            <Button variant="secondary" size="sm" onClick={onRetry}>
              Try again
            </Button>
          )}
          {next && (
            <Button variant="secondary" size="sm" onClick={next.onSelect}>
              {next.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
