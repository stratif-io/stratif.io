import {
  FLAGS,
  LOGOS,
  Value,
  ValueIcon,
  colourOf,
  type IconName,
} from "@stratif-io/design-system";
import { ComponentRow, ComponentSection } from "../components/ComponentSection";
import { Painted } from "../components/Painted";

const COUNTRIES = new Intl.DisplayNames("en", { type: "region" });
const SHOWN = [
  "br",
  "ca",
  "de",
  "es",
  "fr",
  "gb",
  "in",
  "it",
  "jp",
  "pl",
  "us",
];

/** What has no colour of its own takes that of the text. */
const LINES: Record<string, IconName[]> = {
  "Line drawings, for values": [
    "computer",
    "laptop",
    "tablet",
    "phone",
    "watch",
    "tv",
    "console",
    "robot",
    "mail",
    "nothing",
  ],
  "Line drawings, for properties, and for their values that have no other": [
    "event",
    "person",
    "page",
    "web",
    "site",
    "campaign",
    "country",
    "place",
    "language",
    "device",
    "browser",
    "system",
    "screen",
    "time",
    "property",
  ],
};

function All({ icons }: { icons: { icon: IconName; name: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-7 gap-y-3 text-sm font-medium">
      {icons.map(({ icon, name }) => (
        <li key={icon}>
          <Value icon={icon}>{name}</Value>
        </li>
      ))}
    </ul>
  );
}

export function ValuesSection() {
  return (
    <ComponentSection
      id="values"
      title="Values"
      note="What people know by its look has it beside its name, and never alone. A logo gives its colour to its row in a figure. A flag does not: most are blue or red."
    >
      <ComponentRow label="Value, with a flag">
        <All
          icons={SHOWN.map((code) => ({
            icon: `flags/${code}`,
            name: COUNTRIES.of(code.toUpperCase())!,
          }))}
        />
      </ComponentRow>

      <ComponentRow label="Value, with a logo, on colourOf(logo). The red ones are grey: red is for the one thing to look at">
        <ul className="flex flex-wrap gap-3 text-sm font-medium">
          {LOGOS.map((name) => (
            <Painted key={name} colour={colourOf(`logos/${name}`)}>
              <Value icon={`logos/${name}`}>{name}</Value>
            </Painted>
          ))}
        </ul>
      </ComponentRow>

      {Object.entries(LINES).map(([label, names]) => (
        <ComponentRow key={label} label={label}>
          <All
            icons={names.map((name) => ({ icon: name, name: String(name) }))}
          />
        </ComponentRow>
      ))}

      <ComponentRow label="ValueIcon: every flag there is">
        <div className="flex flex-wrap gap-2">
          {FLAGS.map((code) => (
            <span key={code} title={COUNTRIES.of(code.toUpperCase())}>
              <ValueIcon name={`flags/${code}`} />
            </span>
          ))}
        </div>
      </ComponentRow>
    </ComponentSection>
  );
}
