import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@stratif-io/design-system";
import { STORIES } from "./scenario";
import type { ScenarioState } from "./useScenario";

interface Props {
  state: ScenarioState;
  path: string;
  /** What this page shows of the story. */
  look: string;
}

/** The story on screen, and what to look at in it. */
export function StoryBar({ state: { story, changes }, path, look }: Props) {
  const link = (id: string) => `${path}?story=${id}`;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md bg-muted px-3 py-2 text-sm md:flex-nowrap">
      <Select
        value={story.id}
        onValueChange={(id) => window.location.assign(link(id))}
      >
        <SelectTrigger
          aria-label="Story"
          className="h-8 w-44 shrink-0 bg-background"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {STORIES.map(({ id, name }) => (
            <SelectItem key={id} value={id}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="min-w-0 flex-1 basis-60">{look}</p>
      {changes && (
        <a
          href={link(story.id)}
          className="shrink-0 underline underline-offset-4"
        >
          Back to the story
        </a>
      )}
    </div>
  );
}
