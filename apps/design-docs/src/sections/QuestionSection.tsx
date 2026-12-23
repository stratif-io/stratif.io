import { useState } from "react";
import {
  Answer,
  Button,
  Door,
  MiniFlow,
  NumberTab,
  NumberTabs,
  Segmented,
  Sentence,
  WordMenu,
  WordPopover,
  tone,
  type View,
} from "@stratif-io/design-system";
import { ComponentRow, ComponentSection } from "../components/ComponentSection";
import { EVENTS, STEPS } from "../data";

const EVENT_WORDS = [
  { value: "", label: "events" },
  ...EVENTS.map(({ name }, i) => ({
    value: name,
    label: name,
    colour: tone(i % 2 ? 6 : 3).fill,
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
      <WordPopover name="Place" word="any place" end="?">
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
          <Answer title={null} />
        </div>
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
            question="Where do they stop?"
            answer="Most people stop before Invited teammate"
            href="#question"
            onOpen={() => {}}
          >
            <MiniFlow steps={STEPS} worst={2} />
          </Door>
          <Door
            question="Still loading"
            answer={null}
            href="#question"
            onOpen={() => {}}
          />
        </div>
      </ComponentRow>
    </ComponentSection>
  );
}
