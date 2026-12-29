import {
  Button,
  CardLoadingBar,
  Computing,
  NoConnectionScreen,
  QueryError,
  SaveStatus,
  Skeleton,
  Spinner,
  toast,
} from "@stratif-io/design-system";
import { ComponentRow, ComponentSection } from "../components/ComponentSection";

const NOW = Date.now();

export function MessagesSection() {
  return (
    <ComponentSection
      id="messages"
      title="Messages"
      note="What to say while waiting, when there is nothing, and when something goes wrong."
    >
      <ComponentRow label="Skeleton, Spinner, CardLoadingBar">
        <Skeleton className="h-16 w-64 rounded-xl" />
        <Skeleton className="h-16 w-64 rounded-xl">
          Computing People per month
        </Skeleton>
        <Spinner />
        <div className="relative h-16 w-64 overflow-hidden rounded-xl border p-4 text-sm">
          The old numbers stay while the new ones come.
          <CardLoadingBar loading />
        </div>
      </ComponentRow>

      <ComponentRow label="Computing, with a bead for each answer of the page">
        <Computing
          asked={11}
          answered={4}
          running={3}
          names={["Story", "Visits", "Time per visit"]}
          since={NOW}
        />
        <Computing
          asked={1}
          answered={0}
          running={1}
          names={["Funnel"]}
          since={NOW}
        />
      </ComponentRow>

      <ComponentRow label="QueryError">
        <QueryError
          error={new Error('column "plan" does not exist')}
          onRetry={() => {}}
        />
      </ComponentRow>

      <ComponentRow label="QueryError, with a title of its own">
        <QueryError
          title="Your connections did not load"
          error={new Error("stratif.io could not reach its server.")}
          onRetry={() => {}}
        />
      </ComponentRow>

      <ComponentRow label="QueryError, at the time limit of a warehouse that sleeps">
        <QueryError
          error={new DOMException("Query timeout", "TimeoutError")}
          timeoutSeconds={10}
          canBeAsleep
          onRetry={() => {}}
        />
      </ComponentRow>

      <ComponentRow label="QueryError, when there is something to repair">
        <QueryError
          title="Your warehouse does not answer"
          error={new Error('password authentication failed for user "reader"')}
          onRetry={() => {}}
          next={{ label: "Check the connection", onSelect: () => {} }}
        />
      </ComponentRow>

      <ComponentRow label="SaveStatus">
        <SaveStatus status="saving" />
        <SaveStatus status="error" onRetry={() => {}} />
      </ComponentRow>

      <ComponentRow label="toast">
        <Button
          variant="secondary"
          onClick={() => toast("The query is copied")}
        >
          Say it
        </Button>
        <Button
          variant="secondary"
          onClick={() => toast.success("The connection works")}
        >
          Good news
        </Button>
        <Button
          variant="secondary"
          onClick={() => toast.error("The file could not be saved")}
        >
          Bad news
        </Button>
      </ComponentRow>

      <ComponentRow label="NoConnectionScreen, before anything is connected">
        <div className="w-full pb-10">
          <NoConnectionScreen onAddConnection={() => {}} />
        </div>
      </ComponentRow>
    </ComponentSection>
  );
}
