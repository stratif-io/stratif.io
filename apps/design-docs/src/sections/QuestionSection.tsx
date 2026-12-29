import { useState } from "react";
import {
  Answer,
  Button,
  Chapter,
  Chapters,
  Compare,
  Door,
  Habit,
  MiniFlow,
  NumberTab,
  NumberTabs,
  Segmented,
  Sentence,
  WordMenu,
  WordPopover,
  colourAt,
  count,
  type Told,
  type View,
} from "@stratif-io/design-system";
import { ComponentRow, ComponentSection } from "../components/ComponentSection";
import { EVENTS, PEOPLE, STEPS, WEEKS, WEEKS_IN_FULL, follow } from "../data";

const EVENT_WORDS = [
  { value: "", label: "events" },
  ...EVENTS.map(({ name }, i) => ({
    value: name,
    label: name,
    colour: colourAt(i),
    note: `${8 - i},000`,
  })),
];
const UNIT_WORDS = ["day", "week", "month"].map((unit) => ({
  value: unit,
  label: unit,
}));

const NUMBERS = [
  { name: "People", value: "7,520", note: "+49%", hint: "Seen at least once" },
  { name: "Events", value: "308,677", note: "+56%" },
  { name: "Visits", value: "56,817", note: "+54%" },
];

/** The first and the last point of the curve, and what is said of them. */
const STORY: { from: number; to: number; title: string; says: Told[] }[] = [
  {
    from: 0,
    to: 3,
    title: "Nov 2 to Nov 29, steady",
    says: ["About 2,363 people a week. ", follow("6,120 people"), " in all."],
  },
  {
    from: 4,
    to: 4,
    title: "Week of Nov 30, the rise",
    says: [follow("2,599 people"), ", 7% more than in the week before."],
  },
  {
    from: 5,
    to: 5,
    title: "Week of Dec 7, the record",
    says: [follow("2,669 people"), ", 3% more than in the week before."],
  },
];

function SentenceDemo() {
  const [events, setEvents] = useState<string[]>([]);
  const [unit, setUnit] = useState("week");
  return (
    <Sentence>
      How many{" "}
      <WordMenu
        name="Event"
        word={events.join(" or ") || "events"}
        options={EVENT_WORDS}
        values={events}
        onChange={setEvents}
        several
      />{" "}
      per{" "}
      <WordMenu
        name="Per"
        word={unit}
        end=","
        options={UNIT_WORDS}
        values={[unit]}
        onChange={([value]) => setUnit(value)}
      />{" "}
      in{" "}
      <WordPopover name="Place" word="France" icon="flags/fr" end="?">
        {(close) => (
          <div className="p-4">
            <p className="mb-3">This word opens anything.</p>
            <Button size="sm" onClick={close}>
              Close
            </Button>
          </div>
        )}
      </WordPopover>{" "}
      <WordPopover name="Add a condition">
        {() => <p className="p-4">Something to add to the sentence.</p>}
      </WordPopover>
    </Sentence>
  );
}

function AnswerDemo() {
  const [view, setView] = useState<View>("chart");
  return (
    <Answer
      title="308,677 events, 56% more than in the 13 weeks before"
      detail="Completed task makes 25% of them."
      next={{ label: "See the last week day by day", onSelect: () => {} }}
      actions={<Button variant="ghost">Download</Button>}
      views={["chart", "table", "sql"]}
      view={view}
      onView={setView}
    />
  );
}

function StoryDemo() {
  const [lit, setLit] = useState<(typeof STORY)[number] | null>(null);
  return (
    <div className="grid w-full gap-6">
      <Compare
        name="People per week"
        now={PEOPLE}
        labels={WEEKS_IN_FULL}
        ticks={WEEKS}
        format={count}
        lit={lit && [lit.from, lit.to]}
        onRead={(at) =>
          setLit(
            STORY.find(
              ({ from, to }) => at !== null && from <= at && at <= to,
            ) ?? null,
          )
        }
        className="h-[220px]"
      />
      <Chapters label="What happened">
        {STORY.map((one) => (
          <Chapter
            key={one.title}
            title={one.title}
            says={one.says}
            lit={one === lit}
            onLight={(isOn) => setLit(isOn ? one : null)}
          />
        ))}
      </Chapters>
      <Habit
        says={[
          "Since Nov 30, 31% of the people did “Order placed”, against 24% before: ",
          follow("2,331 people"),
          ".",
        ]}
      />
      <Habit
        says={["28 people a week came from the ads, against 330 before."]}
        next={{ label: "See where people come from", onSelect: () => {} }}
      />
      <Chapters label="Still loading" />
    </div>
  );
}

function NumberTabsDemo() {
  const [open, setOpen] = useState("People");
  return (
    <NumberTabs label="What to count" className="w-full">
      {NUMBERS.map((number) => (
        <NumberTab
          key={number.name}
          {...number}
          open={open === number.name}
          onOpen={() => setOpen(number.name)}
        />
      ))}
      <NumberTab
        name="Still loading"
        value={null}
        open={false}
        onOpen={() => {}}
      />
    </NumberTabs>
  );
}

function SegmentedDemo() {
  const [value, setValue] = useState("chart");
  return (
    <Segmented
      label="Show it as"
      options={[
        { value: "chart", label: "Chart" },
        { value: "table", label: "Table" },
        { value: "sql", label: "SQL", tooltip: "The query that ran" },
      ]}
      value={value}
      onChange={setValue}
    />
  );
}

export function QuestionSection() {
  return (
    <ComponentSection
      id="question"
      title="A question and its answer"
      note="A page of the app is a question in plain words, and one sentence that answers it above its figure."
    >
      <ComponentRow label="Sentence, WordMenu, WordPopover">
        <SentenceDemo />
      </ComponentRow>

      <ComponentRow label="Answer">
        <div className="w-full">
          <AnswerDemo />
          <Answer title={null} waiting="Here, what goes on: see Computing" />
        </div>
      </ComponentRow>

      <ComponentRow label="Chapters, Chapter, Habit. What happened, beside its curve: one lights the other">
        <StoryDemo />
      </ComponentRow>

      <ComponentRow label="Segmented">
        <SegmentedDemo />
      </ComponentRow>

      <ComponentRow label="NumberTabs">
        <NumberTabsDemo />
      </ComponentRow>

      <ComponentRow label="Door">
        <div className="grid w-full gap-8 sm:grid-cols-2">
          <Door
            about="Conversion"
            answer="Most people stop before Invited teammate"
            href="#question"
            onOpen={() => {}}
          >
            <MiniFlow steps={STEPS} worst={2} />
          </Door>
          <Door
            about="Still loading"
            answer={null}
            href="#question"
            onOpen={() => {}}
          />
        </div>
      </ComponentRow>
    </ComponentSection>
  );
}
