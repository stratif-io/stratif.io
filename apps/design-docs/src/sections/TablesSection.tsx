import { useState } from "react";
import {
  CodeBlock,
  CopyButton,
  Fold,
  Follow,
  JsonViewer,
  Prose,
  SortHead,
  SqlViewer,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  count,
} from "@stratif-io/design-system";
import { Pagination } from "@/components/shared/Pagination";
import { ComponentRow, ComponentSection } from "../components/ComponentSection";
import { EVENTS } from "../data";

const QUERY =
  "SELECT DATE_TRUNC('week', timestamp) AS week, COUNT(*) AS events FROM events WHERE event_name = 'Signed up' AND country = 'FR' GROUP BY 1 ORDER BY 1";

function TableDemo() {
  const [way, setWay] = useState<"asc" | "desc">("desc");
  const rows = EVENTS.map(({ name, values }) => ({ name, events: values[5] }));
  rows.sort((a, b) => (way === "asc" ? 1 : -1) * (a.events - b.events));
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Event</TableHead>
          <SortHead
            isNumber
            sorted={way}
            onSort={() => setWay(way === "asc" ? "desc" : "asc")}
          >
            Last week
          </SortHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ name, events }) => (
          <TableRow key={name}>
            <TableCell className="font-medium">{name}</TableCell>
            <TableCell className="text-right">{count(events)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Its edge says that there are other weeks. */
function WideTableDemo() {
  const weeks = EVENTS[0].values.map((_, i) => `Week ${i + 1}`);
  return (
    <div className="w-[420px]">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {["Event", ...weeks].map((name) => (
              <TableHead key={name} className="whitespace-nowrap">
                {name}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {EVENTS.map(({ name, values }) => (
            <TableRow key={name}>
              <TableCell className="whitespace-nowrap font-medium">
                {name}
              </TableCell>
              {values.map((value, i) => (
                <TableCell key={i}>{count(value)}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const CALL = `curl -G 'http://localhost:6870/api/analyses/habits' \\
  --data-urlencode 'unit=week' \\
  --data-urlencode 'start_date=2026-12-01'`;

const ANSWER = {
  title: "Half of the people came in one week only",
  columns: [{ name: "Weeks" }, { name: "People" }],
  rows: [
    ["1", 620],
    ["2", 310],
    ["3", 180],
    ["4", 130],
  ],
};
const NOTES: Record<string, string> = {
  title: "The answer in one sentence.",
  "columns.[].name": "Its name.",
  rows: "In each of them, a value for each `column`.",
};

function PaginationDemo() {
  const [page, setPage] = useState(1);
  return (
    <Pagination
      page={page}
      size={50}
      total={7520}
      onPage={setPage}
      className="w-full"
    />
  );
}

export function TablesSection() {
  return (
    <ComponentSection id="tables" title="Tables and code">
      <ComponentRow label="Table, SortHead">
        <TableDemo />
      </ComponentRow>

      <ComponentRow label="Table, wider than its place">
        <WideTableDemo />
      </ComponentRow>

      <ComponentRow label="Follow, a number that takes the people behind it">
        <p>
          <Follow onSelect={() => {}} label="Reddit: 1,240 people">
            1,240
          </Follow>{" "}
          people came from Reddit.
        </p>
      </ComponentRow>

      <ComponentRow label="Pagination">
        <PaginationDemo />
      </ComponentRow>

      <ComponentRow label="SqlViewer, with the word of the question that is pointed at">
        <SqlViewer
          query={QUERY}
          words={{ Event: ["'Signed up'"], Country: ["'FR'"] }}
          lit="Country"
          className="w-full"
        />
      </ComponentRow>

      <ComponentRow label="CodeBlock, code to copy">
        <div className="w-full">
          <CodeBlock label="A question in curl" code={CALL} />
        </div>
      </ComponentRow>

      <ComponentRow label="JsonViewer, the first rows of its lists, with what each field is">
        <JsonViewer
          label="An answer"
          value={ANSWER}
          noteOf={(path) => NOTES[path.join(".")]}
          className="w-full"
        />
      </ComponentRow>

      <ComponentRow label="CopyButton">
        <CopyButton text={CALL} />
      </ComponentRow>

      <ComponentRow label="Prose, what is written as in Markdown">
        <Prose
          text={
            "A thread keeps a part of the people:\n\n- `did`: those who did an event.\n- `is`: those with a property."
          }
        />
      </ComponentRow>

      <ComponentRow label="Fold, a part of a list">
        <div className="w-56 text-sm">
          <Fold name="Audience" startsOpen>
            <p className="px-2 py-1">Sources</p>
          </Fold>
          <Fold name="Behavior" startsOpen={false}>
            <p className="px-2 py-1">Paths</p>
          </Fold>
        </div>
      </ComponentRow>
    </ComponentSection>
  );
}
