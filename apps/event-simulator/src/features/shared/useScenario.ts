import { useEffect, useMemo, useState } from "react";
import {
  readLink,
  writeChanges,
  writeLink,
  type Scenario,
  type Told,
} from "./scenario";

interface State extends Told {
  /** The settings before the last change, to show its impact. */
  before: Scenario | null;
  /** What changed last: moving it again keeps the same comparison. */
  moved: string | null;
}

/** The settings of the page. The address always leads back to them. */
export function useScenario() {
  const [{ story, scenario, people, before }, setState] = useState<State>(
    () => ({
      ...readLink(window.location.search),
      before: null,
      moved: null,
    }),
  );
  const { search, changes } = useMemo(
    () => ({
      search: writeLink({ story, scenario, people }),
      changes: writeChanges({ story, scenario }),
    }),
    [story, scenario, people],
  );

  useEffect(() => {
    window.history.replaceState(null, "", search);
  }, [search]);

  const move = (what: string, change: Partial<Scenario>) =>
    setState((current) => ({
      ...current,
      scenario: { ...current.scenario, ...change },
      before: current.moved === what ? current.before : current.scenario,
      moved: what,
    }));

  /** Nothing else changes: what it moves is only chance. */
  const bring = (people: number) =>
    setState((current) => ({ ...current, people, before: null, moved: null }));

  return { story, scenario, people, before, move, bring, changes };
}

export type ScenarioState = ReturnType<typeof useScenario>;
