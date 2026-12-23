import { people as inPeople } from "@/features/shared/format";
import { PERSONAS, type Persona } from "@/model/personas";
import { LOOKS } from "./looks";

interface IconProps {
  persona: Persona;
  size: number;
}

export const PersonaIcon = ({ persona, size }: IconProps) => (
  <svg
    aria-hidden
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className="shrink-0"
  >
    <circle cx={12} cy={12} r={12} fill={LOOKS[persona].color} />
    <path
      d={LOOKS[persona].icon}
      transform="translate(4.500 4.500) scale(0.625)"
      fill="none"
      stroke="hsl(var(--background))"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

interface Props {
  /** How many of each, one dot standing for `weight` people. */
  counts: Record<Persona, number>;
  weight: number;
  /** What makes a whale, or null when there are none to tell. */
  whaleRule: string | null;
  onFollow: (persona: Persona) => void;
}

/** What people have become. A click follows one of them. */
export const Personas = ({ counts, weight, whaleRule, onFollow }: Props) => (
  <ul
    aria-label="What they have become"
    className="flex flex-wrap gap-x-1 gap-y-1 text-xs"
  >
    {PERSONAS.filter((persona) => persona !== "whale" || whaleRule).map(
      (persona) => (
        <li key={persona} className="min-w-28 flex-1 basis-28">
          <button
            type="button"
            disabled={counts[persona] === 0}
            onClick={() => onFollow(persona)}
            className="flex h-full w-full flex-col rounded-md p-1.5 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
          >
            <span className="flex items-center gap-1.5 text-sm">
              <PersonaIcon persona={persona} size={18} />
              <span className="font-medium">{LOOKS[persona].name}</span>
              <strong className="font-semibold tabular-nums">
                {inPeople(counts[persona] * weight)}
              </strong>
            </span>
            <span className="mt-0.5 block leading-tight text-muted-foreground">
              {persona === "whale" ? whaleRule : LOOKS[persona].rule}
            </span>
          </button>
        </li>
      ),
    )}
  </ul>
);
