import { cn } from "../../lib/utils";

/** Words, where what is between backticks is code. */
export function Coded({ children }: { children: string }) {
  return children.split(/`([^`]+)`/).map((part, i) =>
    i % 2 ? (
      <code
        key={i}
        className="wrap-anywhere rounded-[5px] bg-muted px-[0.35em] py-[0.1em] font-mono text-[0.92em]"
      >
        {part}
      </code>
    ) : (
      part
    ),
  );
}

/** Paragraphs and lists, written as in Markdown. */
export function Prose({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid max-w-[72ch] gap-3 text-pretty text-[15px] leading-[1.6] text-muted-foreground",
        className,
      )}
    >
      {text.split(/\n\s*\n/).map((block, i) =>
        block.startsWith("- ") ? (
          <ul key={i} className="grid list-disc gap-1.5 pl-5">
            {block
              .slice(2)
              .split(/\n- /)
              .map((item, i) => (
                <li key={i}>
                  <Coded>{item}</Coded>
                </li>
              ))}
          </ul>
        ) : (
          <p key={i}>
            <Coded>{block}</Coded>
          </p>
        ),
      )}
    </div>
  );
}
