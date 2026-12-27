import { useState, type CSSProperties, type ReactNode } from "react";
import { deal, gather, layOut } from "../../lib/beads";
import { inPeople } from "../../lib/format";
import { FOLLOW } from "../../lib/sew";
import { useBox } from "../../lib/use-box";
import { cn } from "../../lib/utils";
import { ValueIcon, type IconName } from "../ui/value";

export interface BeadsPack {
  name: string;
  icon?: IconName;
  /** How many people of each kind. */
  counts: number[];
  /** Opens the people of this pack. */
  onSelect?: () => void;
}

export interface BeadsProps {
  /** What people of each colour did: "came back". The last ones are in the middle. */
  kinds: string[];
  /** The biggest first. The small ones are put together. */
  packs: BeadsPack[];
  /** Those who have no pack: how many of each kind. */
  rest?: number[];
  className?: string;
}

const COLOURS = ["mark", "data", "value-2"].map(
  (name) => `hsl(var(--${name}))`,
);
const LATE = 220; // milliseconds, from the first bead that leaves to the last one
const MOVE = "duration-[950ms] ease-[cubic-bezier(0.3,0.75,0.2,1)]";
const total = (counts: number[]) => counts.reduce((sum, n) => sum + n, 0);
const at = (x: number, y: number) => `translate(${x}px, ${y}px)`;
/** Two people out of a thousand have no bead, and they are there. */
const numberOf = ({ counts }: BeadsPack, beads: number[]) =>
  total(beads) || (total(counts) ? "<1" : 0);

/**
 * Everybody, as if they were a hundred. They stand in packs, and each one has the colour of what
 * they did. When the question changes, the same people go from a pack to another.
 */
export function Beads({ kinds, packs, rest, className }: BeadsProps) {
  const { ref, width } = useBox<HTMLDivElement>();
  const [read, setRead] = useState<string | null>(null);

  const { shown, others } = gather(packs, rest);
  const drawn: BeadsPack[] = total(others)
    ? [...shown, { name: "others", counts: others }]
    : shown;
  const dealt = deal(drawn.map(({ counts }) => counts));
  const everybody = kinds.map((_, kind) => total(dealt.map((n) => n[kind])));
  const seats = total(everybody);
  const reading = drawn.findIndex(({ name }) => name === read);
  const own = dealt[reading] ?? [];
  const told = total(own) ? own : everybody;
  // Each pack can also be all those of a colour: they say it themselves.
  const isTold = drawn.every(({ name }, i) => name === kinds[i]);

  const layout =
    width > 0
      ? layOut(
          drawn.map((pack, i) => ({ ...pack, counts: dealt[i] })),
          width,
        )
      : null;
  return (
    <div ref={ref} className={cn("min-w-0", className)}>
      {layout && (
        <div
          className="relative transition-[height] duration-700 ease-out motion-reduce:transition-none"
          style={{ height: layout.height }}
        >
          {/* With another width, everybody is at their new place at once. */}
          <div key={width}>
            <svg
              aria-hidden="true"
              width={width}
              height={layout.height}
              className="absolute inset-0 overflow-visible"
            >
              {layout.beads.map(({ id, kind, pack, x, y }, i) => (
                <circle
                  key={id}
                  r={layout.radius}
                  data-far={reading >= 0 && reading !== pack}
                  className="transition-[transform,opacity] duration-[950ms,200ms] ease-[cubic-bezier(0.3,0.75,0.2,1)] data-[far=true]:opacity-25 motion-reduce:transition-none"
                  style={{
                    fill: COLOURS[kind],
                    transform: at(x, y),
                    transitionDelay: `${(i * 37) % LATE}ms, 0ms`,
                  }}
                />
              ))}
            </svg>
            {layout.packs.map(({ left, top, wide, foot }, i) => (
              <Pack
                key={drawn[i].name}
                {...drawn[i]}
                number={numberOf(drawn[i], dealt[i])}
                label={[
                  `${numberOf(drawn[i], dealt[i])} of ${inPeople(seats)}`,
                  ...kinds
                    .map((kind, k) => `${dealt[i][k]} ${kind}`)
                    .filter((_, k) => dealt[i][k]),
                ].join(", ")}
                onRead={(isRead) => setRead(isRead ? drawn[i].name : null)}
                style={{
                  transform: at(left, top),
                  width: wide,
                  paddingTop: foot - top,
                }}
              />
            ))}
          </div>
        </div>
      )}
      <div
        aria-hidden={isTold}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 motion-reduce:transition-none",
          isTold ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]",
        )}
      >
        <div className="flex min-h-0 flex-wrap gap-x-6 gap-y-1.5 overflow-hidden text-[14.5px] text-muted-foreground">
          <p>{`Out of ${inPeople(total(told))}:`}</p>
          <ul className="flex flex-wrap gap-x-6 gap-y-1.5">
            {kinds.map((kind, k) => (
              <li key={kind} className="flex items-center gap-2">
                <i
                  aria-hidden="true"
                  className="size-3 rounded-full"
                  style={{ background: COLOURS[k] }}
                />
                <span>
                  <b className="font-[640] text-foreground">{told[k]}</b> {kind}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** What a pack is: over its beads, then under them. */
function Pack({
  name,
  icon,
  number,
  label,
  onSelect,
  onRead,
  style,
}: Pick<BeadsPack, "name" | "icon" | "onSelect"> & {
  number: ReactNode;
  label: string;
  onRead: (isRead: boolean) => void;
  style: CSSProperties;
}) {
  const said = { "aria-label": `${name}: ${label}` };
  const words = (
    <>
      <span className="type-number mt-2 block !text-[26px]">{number}</span>
      <span className="-mx-1 mt-0.5 line-clamp-3 text-balance text-[14.5px] leading-[1.25] text-muted-foreground wrap-break-word">
        {icon && (
          <ValueIcon name={icon} className="mr-1.5 inline align-[-3px]" />
        )}
        {name}
      </span>
    </>
  );
  const box = cn(
    "absolute left-0 top-0 rounded-lg text-center transition-[transform,opacity] motion-reduce:transition-none starting:opacity-0",
    MOVE,
  );
  const reading = {
    onPointerEnter: () => onRead(true),
    onPointerLeave: () => onRead(false),
  };
  if (!onSelect)
    return (
      <div role="img" className={box} style={style} {...said} {...reading}>
        {words}
      </div>
    );
  return (
    <button
      type="button"
      title={FOLLOW}
      onClick={onSelect}
      onFocus={() => onRead(true)}
      onBlur={() => onRead(false)}
      className={cn(
        box,
        "cursor-needle decoration-[1.5px] underline-offset-4 hover:underline",
      )}
      style={style}
      {...said}
      {...reading}
    >
      {words}
    </button>
  );
}
