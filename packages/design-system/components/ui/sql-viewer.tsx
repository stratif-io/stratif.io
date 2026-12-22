import { lazy, Suspense } from "react";

const SqlEditor = lazy(() => import("./sql-editor"));

export interface SqlViewerProps {
  query: string;
  dark: boolean;
  fontSize?: string;
}

/** Read-only SQL. Plain text at first: the editor is loaded only when needed. */
export function SqlViewer({ fontSize = "11px", ...props }: SqlViewerProps) {
  return (
    <Suspense
      fallback={
        <pre className="overflow-auto p-1.5 font-mono" style={{ fontSize }}>
          {props.query}
        </pre>
      }
    >
      <SqlEditor fontSize={fontSize} {...props} />
    </Suspense>
  );
}
