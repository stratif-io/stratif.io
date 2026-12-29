import { useEffect, useState } from "react";
import { PageHeader, Segmented } from "@stratif-io/design-system";
import { ControlsSection } from "./sections/ControlsSection";
import { FiguresSection } from "./sections/FiguresSection";
import { FrameSection } from "./sections/FrameSection";
import { MessagesSection } from "./sections/MessagesSection";
import { QuestionSection } from "./sections/QuestionSection";
import { TablesSection } from "./sections/TablesSection";
import { ValuesSection } from "./sections/ValuesSection";

const SECTIONS = [
  { id: "question", name: "Question and answer", Section: QuestionSection },
  { id: "figures", name: "Figures", Section: FiguresSection },
  { id: "values", name: "Values", Section: ValuesSection },
  { id: "tables", name: "Tables and code", Section: TablesSection },
  { id: "controls", name: "Controls", Section: ControlsSection },
  { id: "messages", name: "Messages", Section: MessagesSection },
  { id: "frame", name: "Frame", Section: FrameSection },
];

function ThemeSwitch() {
  const [theme, setTheme] = useState(() =>
    matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
  );
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);
  return (
    <Segmented
      label="Theme"
      options={[
        { value: "light", label: "Light" },
        { value: "dark", label: "Dark" },
      ]}
      value={theme}
      onChange={setTheme}
    />
  );
}

export function DesignSystemPage() {
  return (
    <div className="h-dvh overflow-y-auto scroll-smooth bg-background text-foreground motion-reduce:scroll-auto">
      <div className="mx-auto grid max-w-[1320px] gap-x-12 px-7 desk:grid-cols-[190px_minmax(0,1fr)] max-desk:px-4">
        <nav
          aria-label="Sections"
          className="top-0 z-10 bg-background py-3 desk:sticky desk:h-dvh desk:py-8"
        >
          <ul className="flex flex-wrap gap-x-4 desk:grid desk:gap-0.5">
            {SECTIONS.map(({ id, name }) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="flex min-h-8 items-center rounded-md text-sm font-medium text-muted-foreground hover:text-foreground desk:-mx-2.5 desk:px-2.5 desk:hover:bg-accent"
                >
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <main className="min-w-0 space-y-24 pb-24 pt-8 max-desk:pt-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <PageHeader
              title="stratif.io design system"
              subtitle="Every shared component, as the app shows it."
            />
            <ThemeSwitch />
          </div>
          {SECTIONS.map(({ id, Section }) => (
            <Section key={id} />
          ))}
        </main>
      </div>
    </div>
  );
}
