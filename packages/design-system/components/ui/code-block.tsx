import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { CopyButton } from "./copy-button";

/** A block of code, or of what looks like it, with a way to take it. */
export function CodeFrame({
  copied,
  label,
  className,
  children,
}: {
  /** What the button copies. */
  copied: string;
  /** What it is, for people who cannot see it. */
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("relative rounded-xl bg-muted", className)}>
      <div
        role="region"
        aria-label={label}
        tabIndex={0}
        className="overflow-auto rounded-xl px-6 py-5 font-mono text-sm leading-[1.7] [font-variant-ligatures:none] max-desk:p-4 max-desk:text-[12.5px]"
      >
        {children}
      </div>
      <CopyButton
        text={copied}
        size="sm"
        className="absolute right-2.5 top-2.5 bg-muted hover:bg-selected max-desk:static max-desk:mb-1.5 max-desk:ml-1"
      />
    </div>
  );
}

const STRINGS = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)/;

/** Code to copy. What is between quotes stands out: the rest is the grammar of a language. */
export function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <CodeFrame copied={code} label={label}>
      <pre className="whitespace-pre-wrap wrap-anywhere desk:pr-16">
        {code.split(STRINGS).map((part, i) => (
          <span key={i} className={i % 2 ? undefined : "text-faint"}>
            {part}
          </span>
        ))}
      </pre>
    </CodeFrame>
  );
}
