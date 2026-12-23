import { useState } from "react";
import { Button, copyText } from "@stratif-io/design-system";
import { people } from "./format";
import type { ScenarioState } from "./useScenario";

// Fewer would leave most charts of stratif.io empty.
const FEWEST = 1000;

interface Props extends Pick<ScenarioState, "story" | "changes" | "scenario"> {
  /** Users expected on the page. */
  expected: number;
}

/** The same scenario, in a real database, to look at them in stratif.io. */
export function SeedCommand({ story, changes, scenario, expected }: Props) {
  const [copied, setCopied] = useState("");
  const users = Math.max(FEWEST, Math.round(expected));
  const command = `uv run seed --story ${story.id} --users ${users}${changes && ` --settings "${changes}"`}`;
  return (
    <section className="mt-4 border-t pt-3 text-sm">
      <h2 className="font-medium">Send this story to your data warehouse</h2>
      <p className="mt-1 text-muted-foreground">
        This command draws {people(users)} people from the same settings, writes{" "}
        {scenario.days} days of their events in the databases of your{" "}
        <code>connections.yaml</code>, and connects stratif.io to them.{" "}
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
