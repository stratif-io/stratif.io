import { useState } from "react";
import {
  Follow,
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
    <ComponentSection id="tables" title="Tables and SQL">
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
    </ComponentSection>
  );
}
