import { cn } from "../../lib/utils";
import { isTimeoutError } from "../../lib/api/semaphore";
import { TYPOGRAPHY } from "../../lib/constants";
import { Button } from "./button";

interface QueryErrorProps {
  error: Error | null | unknown;
  title?: string;
  className?: string;
  onRetry?: () => void;
  /** The limit set on the connection, to name it when it was reached. */
  timeoutSeconds?: number;
}

function reason(error: unknown, timeoutSeconds?: number) {
  if (isTimeoutError(error))
    return `The query took ${
      timeoutSeconds
        ? `more than ${timeoutSeconds} seconds`
        : "longer than the connection allows"
    }, so it was stopped. A shorter period, or fewer conditions, will be faster.`;
  if (error instanceof Error) return error.message;
  return "The server did not say why.";
}

/** In place of a figure that could not be drawn. */
export function QueryError({
  error,
  title = "This question has no answer yet",
  className,
  onRetry,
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
      {onRetry && (
        <Button
          variant="secondary"
          size="sm"
          onClick={onRetry}
          className="mt-2"
        >
          Try again
        </Button>
      )}
    </div>
  );
}
