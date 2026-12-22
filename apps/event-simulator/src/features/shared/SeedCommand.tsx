import { useState } from "react";
import { Button, copyText } from "@stratif-io/design-system";
import type { ScenarioState } from "./useScenario";

/** The same users, in a real database, to look at them in stratif.io. */
export function SeedCommand({ story, changes }: ScenarioState) {
  const [copied, setCopied] = useState("");
  const command = `uv run seed --story ${story.id}${changes && ` --settings "${changes}"`}`;
  return (
    <section className="mt-4 border-t pt-3 text-sm">
      <h2 className="font-medium">Send these users to your data warehouse</h2>
      <p className="mt-1 text-muted-foreground">
        This command draws 10,000 people from the same settings, writes 90 days
        of their events in the databases of your <code>connections.yaml</code>,
        and connects stratif.io to them.{" "}
        <a
          className="underline underline-offset-4 hover:text-foreground"
          href="https://docs.stratif.io/event-simulator/seeding/"
        >
          How to use it
        </a>
      </p>
      <div className="mt-2 flex items-center gap-2">
        <code className="min-w-0 flex-1 select-all overflow-x-auto whitespace-nowrap rounded-md bg-muted px-3 py-2">
          {command}
        </code>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void copyText(command).then(() => setCopied(command))}
        >
          {copied === command ? "Copied" : "Copy"}
        </Button>
      </div>
    </section>
  );
}
