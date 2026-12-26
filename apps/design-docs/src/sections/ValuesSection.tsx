import {
  FLAGS,
  LOGOS,
  Value,
  ValueIcon,
  type IconName,
} from "@stratif-io/design-system";
import { ComponentRow, ComponentSection } from "../components/ComponentSection";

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
      note="What people know by its look has it beside its name: never alone, and never instead of a colour of the figure."
    >
      <ComponentRow label="Value, with a flag">
        <All
          icons={SHOWN.map((code) => ({
            icon: `flags/${code}`,
            name: COUNTRIES.of(code.toUpperCase())!,
          }))}
        />
      </ComponentRow>

      <ComponentRow label="Value, with a logo. The black ones turn white on a dark page">
        <All icons={LOGOS.map((name) => ({ icon: `logos/${name}`, name }))} />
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
