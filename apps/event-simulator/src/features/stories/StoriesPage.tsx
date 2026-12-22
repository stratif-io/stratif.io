import { useTheme } from "@/hooks/useTheme";
import { PageShell } from "@/features/shared/PageShell";
import { STORIES } from "@/features/shared/scenario";
import { StoryCard } from "./StoryCard";

export function StoriesPage() {
  const theme = useTheme();
  return (
    <PageShell
      path="/"
      title="Product analytics, told by products you know"
      lead="Open a story: watch people come, stay or leave one by one, and see what it does to retention, DAU, MAU and conversion. Facts have a source. The settings are our estimates, chosen to show the shape of what happened: they are not data of these companies."
      theme={theme}
    >
      <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {STORIES.map((story) => (
          <StoryCard key={story.id} story={story} />
        ))}
      </div>
    </PageShell>
  );
}
