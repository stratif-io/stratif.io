import type { CSSProperties } from "react";
import { jsonLines, type NoteOf } from "../../lib/json-lines";
import { CodeFrame } from "./code-block";
import { Coded } from "./prose";

export interface JsonViewerProps {
  value: unknown;
  /** What it is, for people who cannot see it. */
  label: string;
  /** What each field is: it is written beside it. */
  noteOf?: NoteOf;
  className?: string;
}

const VALUE = /^(["\d-].*?|\[.+\]|true|false|null)(,?)$/;

/** What a line says. A value has the colour of data, and what goes around it is grammar. */
function Said({ children }: { children: string }) {
  const [, value, end] = VALUE.exec(children) ?? [];
  return (
    <span className="text-faint">
      {value ? <span className="text-data">{value}</span> : children}
      {end}
    </span>
  );
}

/** A JSON to read: the first rows of its lists, and what each field is beside it. */
export function JsonViewer({
  value,
  label,
  noteOf,
  className,
}: JsonViewerProps) {
  return (
    <CodeFrame
      copied={JSON.stringify(value, null, 2)}
      label={label}
      className={className}
    >
      {/* Without the place for two columns, what a field is goes under it. */}
      <div className="@container">
        {jsonLines(value, noteOf).map(({ depth, name, text, note }, i) => (
          <div
            key={i}
            className="gap-6 @2xl:flex"
            style={{ "--depth": `${depth * 2}ch` } as CSSProperties}
          >
            <code className="block min-w-0 flex-1 truncate pl-(--depth)">
              {name !== undefined && (
                <span className="text-faint">
                  {'"'}
                  <span className="text-foreground">{name}</span>
                  {'": '}
                </span>
              )}
              <Said>{text}</Said>
            </code>
            {note && (
              <span className="mb-1.5 block text-pretty pl-(--depth) font-sans text-[13px] leading-[1.45] text-muted-foreground @2xl:mb-0 @2xl:w-[42%] @2xl:shrink-0 @2xl:pl-0 @2xl:leading-[1.75]">
                <Coded>{note}</Coded>
              </span>
            )}
          </div>
        ))}
      </div>
    </CodeFrame>
  );
}
