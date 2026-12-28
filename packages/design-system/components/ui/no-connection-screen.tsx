import { TYPOGRAPHY } from "../../lib/constants";
import { Button } from "./button";

interface NoConnectionScreenProps {
  onAddConnection?: () => void;
}

/** The first screen of somebody who has just installed stratif.io. */
export function NoConnectionScreen({
  onAddConnection,
}: NoConnectionScreenProps) {
  return (
    <div className="flex max-w-[620px] flex-col items-start pt-[12vh]">
      <h1 className={TYPOGRAPHY.pageTitle}>Where are your events?</h1>
      <p className="mt-3 text-[17px] leading-relaxed text-muted-foreground">
        stratif.io asks its questions to the table where they already are, in
        DuckDB, SQLite, PostgreSQL, MySQL, MariaDB, ClickHouse, Snowflake,
        BigQuery or Databricks. Connect it, say which columns hold the person,
        the event and the time, and every page has something to show.
      </p>
      {onAddConnection && (
        <Button onClick={onAddConnection} size="lg" className="mt-6">
          Connect a database
        </Button>
      )}
    </div>
  );
}
