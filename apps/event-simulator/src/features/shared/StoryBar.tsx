import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@stratif-io/design-system";
import { STORIES } from "./scenario";
import type { ScenarioState } from "./useScenario";

const link = (id: string, people: number) =>
  `/play?story=${id}&people=${people}`;

/** The story on screen, and what happened. */
export function StoryBar({ story, changes, people }: ScenarioState) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm md:flex-nowrap">
      <Select
        value={story.id}
        onValueChange={(id) => window.location.assign(link(id, people))}
      >
        <SelectTrigger aria-label="Story" className="h-9 w-44 shrink-0">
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
      <p className="min-w-0 flex-1 basis-60">
        {story.story}{" "}
        <span className="text-muted-foreground">
          The settings are our estimates.
        </span>
      </p>
      {changes && (
        <a
          href={link(story.id, people)}
          className="shrink-0 underline underline-offset-4"
        >
          Back to the story
        </a>
      )}
    </div>
  );
}
