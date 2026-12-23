import { useEffect, useState } from "react";
import { sqlParts, type SqlWords } from "../../lib/sql-parts";
import { cn } from "../../lib/utils";

export interface SqlViewerProps {
  query: string;
  /** What the words of the question look like in the query, to mark them. */
  words?: SqlWords;
  /** The word under the pointer, in the question. */
  lit?: string | null;
  className?: string;
}

/** SQL to read. As it is at first: what puts it in order is loaded when needed. */
export function SqlViewer({ query, words, lit, className }: SqlViewerProps) {
  const [pretty, setPretty] = useState({ query, text: query });

  useEffect(() => {
    let shown = true;
    void import("../../lib/format-sql").then(({ prettySql }) => {
      if (shown) setPretty({ query, text: prettySql(query) });
    });
    return () => {
      shown = false;
    };
  }, [query]);

  const text = pretty.query === query ? pretty.text : query;
  return (
    <pre
      tabIndex={0}
      className={cn(
        "overflow-auto whitespace-pre-wrap rounded-xl bg-muted px-6 py-5 font-mono text-sm leading-[1.7] [font-variant-ligatures:none] max-desk:p-4 max-desk:text-[12.5px]",
        className,
      )}
    >
      {sqlParts(text, words).map((part, i) =>
        part.kind === "word" ? (
          <mark
            key={i}
            className={cn(
              "-mx-px rounded px-1 py-0.5 font-semibold transition-colors",
              part.word === lit
                ? "bg-foreground text-background"
                : "bg-selected text-foreground",
            )}
          >
            {part.text}
          </mark>
        ) : (
          <span
            key={i}
            className={part.kind === "grammar" ? "text-faint" : undefined}
          >
            {part.text}
          </span>
        ),
      )}
    </pre>
  );
}
