import {
  Children,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { takeNext } from "../../lib/arrows";
import { foldAway } from "../../lib/fold-away";
import { count, percent } from "../../lib/format";
import { goAlong } from "../../lib/go-along";
import { AIM, HOLE, SEWN } from "../../lib/sew";
import { useLeaving } from "../../lib/use-leaving";
import { useRowNames } from "../../lib/use-row-names";
import { staysStill } from "../../lib/use-tween";
import { cn } from "../../lib/utils";
import { Skeleton } from "../ui/skeleton";
import { ValueIcon, type IconName } from "../ui/value";
import { Name } from "./Name";
import { Seam } from "./Seam";

const FOLDS = 400; // milliseconds, as the classes below and animate-fold
const FOLD = "duration-[400ms] ease-(--ease-fold)";
/** A drawer opens and closes, whatever its height. Its words are faint while they are cut. */
const OPEN =
  "grid grid-rows-[1fr] [transition:grid-template-rows_400ms_var(--ease-fold),opacity_400ms_ease-in] starting:grid-rows-[0fr] starting:opacity-0";
const SHUT =
  "pointer-events-none invisible grid grid-rows-[0fr] opacity-0 [transition:grid-template-rows_400ms_var(--ease-fold),opacity_400ms_var(--ease-out),visibility_400ms]";
/** It is drawn once more, as it was: nothing in it may start again. */
const GONE =
  "pointer-events-none grid grid-rows-[1fr] animate-fold **:transition-none!";
const LINK =
  "text-left text-[14px] font-medium text-muted-foreground underline decoration-mark decoration-[1.5px] underline-offset-[5px] transition-colors hover:text-foreground hover:decoration-foreground";

/**
 * What a line says for a while: it unfolds when it comes, and folds as it was when it goes.
 * It has some room around it, for the line around a button that has the focus.
 */
function Drawer({
  children,
  room = "[--room:4px]",
}: {
  children: ReactNode;
  room?: string;
}) {
  const isShut = !children;
  const last = useRef(children);
  if (!isShut) last.current = children;
  const [isEmpty, setEmpty] = useState(isShut);
  useEffect(() => {
    if (!isShut) return setEmpty(false);
    const timer = setTimeout(() => setEmpty(true), FOLDS);
    return () => clearTimeout(timer);
  }, [isShut]);
  if (isShut && (isEmpty || staysStill())) return null;
  return (
    <div
      aria-hidden={isShut}
      className={cn("-m-(--room)", room, isShut ? SHUT : OPEN)}
    >
      <div className="min-h-0 overflow-hidden p-(--room)">{last.current}</div>
    </div>
  );
}

export interface ThreadProps {
  /** Some `ThreadLine`s: each one goes on with a part of the people of the one before. */
  children: ReactNode;
  className?: string;
}

/** Some people, a part of them, a part of that part… sewn together by the same thread. */
export function Thread({ children, className }: ThreadProps) {
  const lines = Children.count(children);
  const cloth = useRef<HTMLOListElement>(null);
  const known = useRef(lines);
  const top = () => cloth.current!.getBoundingClientRect().top;
  // What was seen: the title above the lines changes with them, and pushes them.
  const seen = useRef({ top: 0, all: [] as Element[] });
  if (lines !== known.current)
    seen.current = { top: top(), all: [...cloth.current!.children] };

  useLayoutEffect(() => {
    if (lines === known.current) return;
    known.current = lines;
    const list = cloth.current!;
    const gone = seen.current.all.filter((line) => !line.isConnected);
    foldAway(list, gone, FOLDS);
    return goAlong(list.lastElementChild!, FOLDS, top() - seen.current.top);
  }, [lines]);

  return (
    <div className={cn("relative", className)}>
      <ol ref={cloth} className="relative grid gap-3.5">
        {children}
      </ol>
      <Seam on={cloth} lines={lines} />
    </div>
  );
}

/** Some of the people of a line. */
export interface ThreadPart {
  id: string;
  name: string;
  icon?: IconName;
  value: number;
  /** What the others are called. Nothing when they have a row of their own. */
  rest?: string;
  /** The one thing to look at. */
  hot?: boolean;
  /** Ends the list, even when it is too long to show it all. */
  isLast?: boolean;
}

export interface ThreadLineProps {
  /** `null` until it is known. */
  value: number | null;
  /** Who they are, after the number: "of them were in Iceland". */
  said: string;
  /** The people that this line has left out. */
  others?: { label: string; onSelect: () => void };
  /** The ways to look at these people, and the one that is open. */
  looks: { id: string; name: string }[];
  look: string;
  onLook: (id: string) => void;
  /** Other ways, after the first ones. */
  more?: ReactNode;
  /** What this look says, in one sentence. `null` until it is known. */
  finding: string | null;
  /** `null` until they are known. */
  parts: ThreadPart[] | null;
  /** Shows the same parts, in the place of their list. */
  figure?: ReactNode;
  /** What has to be known to read the parts. */
  note?: string;
  /**
   * The part that the next line goes on with: these people, or everybody else. Their number is
   * `null` until it is known.
   */
  kept?: { id: string; value: number | null; isRest?: boolean };
  onKeep: (id: string, isRest: boolean) => void;
  /** Cuts the thread here. */
  onResume: () => void;
  /** It answers the question before: the new one is on its way. */
  old?: boolean;
}

/** How many people, who they are, and what can be said of them. A part of them goes on. */
export function ThreadLine({
  value,
  said,
  others,
  looks,
  look,
  onLook,
  more,
  finding,
  parts,
  figure,
  note,
  kept,
  onKeep,
  onResume,
  old,
}: ThreadLineProps) {
  const isFolded = Boolean(kept);
  const fade = cn("transition-opacity duration-200", old && "opacity-40");
  return (
    <li
      className={cn(
        "relative grid grid-cols-[minmax(0,1fr)] rounded-[14px] bg-cloth transition-[padding] max-desk:pl-[42px] max-desk:pr-4",
        "desk:grid-cols-[minmax(0,212px)_72px_minmax(0,1fr)] desk:px-6",
        FOLD,
        isFolded ? "py-4" : "py-6 max-desk:py-5",
        "not-first:animate-sew",
      )}
    >
      <div className="desk:text-right">
        <strong
          className={cn(
            "relative block font-[660] tracking-[-0.015em] transition-[font-size] [font-stretch:80%]",
            FOLD,
            isFolded ? "text-[34px]" : "text-[60px] max-desk:text-[48px]",
            "leading-[.85]", // after the sizes, that have their own
          )}
        >
          {value === null ? (
            <Skeleton className="h-[1em] w-[1.6em] bg-selected desk:ml-auto" />
          ) : (
            count(value)
          )}
          <span
            {...HOLE}
            className="absolute top-1/2 size-0.5 max-desk:-left-[21px] desk:-right-[24px]"
          />
        </strong>
        <p className="mt-1.5 text-balance text-[15px] leading-snug text-muted-foreground">
          {said}
        </p>
        <Drawer>
          {others && !isFolded && (
            <button
              type="button"
              onClick={others.onSelect}
              className={cn(LINK, "mt-2.5 max-desk:min-h-11 desk:text-right")}
            >
              {others.label}
            </button>
          )}
        </Drawer>
      </div>
      <div className="flex min-w-0 flex-col max-desk:mt-3 desk:col-start-3">
        {/* They are 6 pixels higher than their line. */}
        <Drawer room="[--room:10px]">
          {!isFolded && (
            <div
              className={cn(
                "-mt-1.5 mb-3 flex min-h-9 flex-wrap items-center gap-x-[18px] gap-y-1.5 max-desk:min-h-11",
                // On a phone, they will take two lines.
                !looks.length && "max-tablet:min-h-[94px]",
              )}
            >
              <Looks looks={looks} look={look} onLook={onLook} />
              {more}
            </div>
          )}
        </Drawer>
        <Drawer>
          {finding === null ? (
            <>
              <span className="sr-only">Asking your warehouse</span>
              <Skeleton className="mb-2.5 h-6 w-[min(420px,90%)] bg-selected max-tablet:h-12" />
            </>
          ) : (
            finding && (
              <p
                className={cn(
                  "mb-2.5 text-balance text-[19px] font-[640] leading-tight [font-stretch:92%]",
                  fade,
                )}
              >
                {finding}
              </p>
            )
          )}
        </Drawer>
        <Drawer>
          {!isFolded && figure && <div className={fade}>{figure}</div>}
        </Drawer>
        <Parts
          parts={parts}
          of={`${look} ${said}`}
          all={value ?? 0}
          kept={kept}
          onKeep={onKeep}
          onResume={onResume}
          isDrawn={Boolean(figure)}
          className={fade}
        />
        <Drawer>
          {note && !isFolded && (
            <p className={cn("mt-2.5 text-[13.5px] text-faint", fade)}>
              {note}
            </p>
          )}
        </Drawer>
      </div>
    </li>
  );
}

function Looks({
  looks,
  look,
  onLook,
}: Pick<ThreadLineProps, "looks" | "look" | "onLook">) {
  return (
    <div
      role="tablist"
      aria-label="Look at these people"
      onKeyDown={takeNext}
      // What follows goes to the line with them.
      className="contents"
    >
      {looks.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={id === look}
          tabIndex={id === look ? 0 : -1}
          onClick={() => onLook(id)}
          className={cn(
            "min-h-9 border-b-2 text-[14px] transition-colors max-desk:min-h-11",
            id === look
              ? "border-foreground font-[640]"
              : "border-transparent font-[520] text-muted-foreground hover:text-foreground",
          )}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

const FIRST = 8; // rows, before the rest of a long list
/** As many are on their way: the page does not go up and down while they come. */
const COMING = Array.from({ length: FIRST }, (_, i) => String(i));

function Parts({
  parts,
  of,
  all,
  kept,
  onKeep,
  onResume,
  isDrawn,
  className,
}: Pick<ThreadLineProps, "parts" | "kept" | "onKeep" | "onResume"> & {
  /** Whose parts they are, and how they are looked at. */
  of: string;
  /** How many people there are. */
  all: number;
  isDrawn: boolean;
  className?: string;
}) {
  const [whole, setWhole] = useState<string>();
  const isWhole = whole === of;
  const isKept = ({ id }: ThreadPart) => id === kept?.id;
  const wasKept = useRef(kept?.id);
  useEffect(() => {
    wasKept.current = kept?.id;
  }, [kept?.id]);
  const always = parts?.filter(({ isLast }) => isLast).length ?? 0;
  const shown = (parts ?? []).filter(
    (part, i) => isWhole || i < FIRST - always || part.isLast || isKept(part),
  );
  const most = Math.max(...shown.map(({ value }) => value));
  const names = useRowNames(parts ? shown.map(({ id }) => id) : COMING);
  // Those that nothing replaces fold under the others.
  const rows = useLeaving(
    names.map((name, i) => ({
      name,
      part: shown[i],
      width: shown[i]?.value / most,
    })),
    FOLDS,
  );
  const left = (parts?.length ?? 0) - shown.length;
  return (
    <>
      <ul className={cn("-mt-1.5", className)}>
        {rows.map(({ name, part, width, isGone }) => {
          const isShut =
            isGone || (part && (kept ? !isKept(part) : isDrawn)) || false;
          return (
            <li
              key={name}
              aria-hidden={isShut || !part}
              className={isGone ? GONE : isShut ? SHUT : OPEN}
            >
              <div className="min-h-0 overflow-hidden">
                {!part ? (
                  <div className="mt-1.5 flex gap-1.5">
                    <Skeleton className={cn(ROW, "bg-background")} />
                    <span className={SIDE} />
                  </div>
                ) : isKept(part) ? (
                  <Kept part={part} {...kept!} all={all} onResume={onResume} />
                ) : (
                  <Part
                    part={part}
                    width={width}
                    from={part.id === wasKept.current ? 1 : 0}
                    all={all}
                    onKeep={(isRest) => onKeep(part.id, isRest)}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Drawer>
        {!kept && !isDrawn && left > 0 && (
          <button
            type="button"
            onClick={() => setWhole(of)}
            className={cn(LINK, "mt-2.5 max-desk:min-h-11")}
          >
            See {count(left)} more
          </button>
        )}
      </Drawer>
    </>
  );
}

const ROW =
  "relative flex min-h-10 min-w-0 grow items-center gap-3 overflow-hidden rounded-lg px-3 py-1.5 text-left text-[14.5px] leading-tight max-desk:min-h-11";
const SHARE = "relative w-[52px] shrink-0 whitespace-nowrap text-right";
/** What else can be done with a row. The numbers stay in their column without it. */
const SIDE = "flex w-[62px] shrink-0";
const SIDE_BUTTON =
  "grow rounded-lg text-[13.5px] text-faint transition-colors hover:bg-selected hover:text-foreground";

/** A click keeps these people, and the small one at the end keeps all the others. */
function Part({
  part: { name, icon, value, rest, hot },
  width,
  from,
  all,
  onKeep,
}: {
  part: ThreadPart;
  /** How much of the row is filled, and how much it is when it comes. */
  width: number;
  from: number;
  all: number;
  onKeep: (isRest: boolean) => void;
}) {
  const share = percent(all ? value / all : 0);
  return (
    <div className="mt-1.5 flex gap-1.5">
      <button
        type="button"
        aria-label={`${name}: ${count(value)}, ${share}`}
        onClick={() => onKeep(false)}
        {...AIM}
        className={cn(ROW, "group/part bg-background")}
      >
        <i
          aria-hidden="true"
          className={cn(
            "absolute inset-y-0 left-0 [transition:width_400ms_var(--ease-fold),background-color_150ms] starting:w-(--from)!",
            hot
              ? "bg-hot/20 group-hover/part:bg-hot/40"
              : "bg-data/15 group-hover/part:bg-data/35",
          )}
          style={
            {
              width: `${100 * width}%`,
              "--from": `${100 * from}%`,
            } as CSSProperties
          }
        />
        {icon && <ValueIcon name={icon} className="relative" />}
        <span className="relative min-w-0 grow font-[520]">
          <Name of={name} />
        </span>
        <b className="relative font-[660]">{count(value)}</b>
        <span className={cn(SHARE, "text-muted-foreground")}>{share}</span>
      </button>
      <span className={SIDE}>
        {rest && value < all && (
          <button
            type="button"
            aria-label={`without ${name}`}
            onClick={() => onKeep(true)}
            className={SIDE_BUTTON}
          >
            without
          </button>
        )}
      </span>
    </div>
  );
}

/** The part that goes on. It has the number of the next line. */
function Kept({
  part: { name, icon, rest = name },
  value,
  isRest,
  all,
  onResume,
}: {
  part: ThreadPart;
  value: number | null;
  isRest?: boolean;
  all: number;
  onResume: () => void;
}) {
  const share = value === null ? null : all ? value / all : 0;
  const [from] = useState(share ?? 1);
  return (
    <div className="mt-1.5 flex gap-1.5">
      <div {...SEWN} className={cn(ROW, "bg-data/35 text-white")}>
        <i
          aria-hidden="true"
          // The others are at the end of the row, where "without" is.
          className={cn(
            "absolute inset-y-0 w-full animate-fill bg-data-solid",
            isRest ? "right-0" : "left-0",
          )}
          style={{ "--from": `${100 * from}%` } as CSSProperties}
        />
        {icon && !isRest && (
          <span className="relative grid size-5 shrink-0 place-items-center rounded-full bg-white">
            <ValueIcon
              name={icon}
              className="size-3.5 text-[#0a0b0d] dark:invert-0"
            />
          </span>
        )}
        <span className="relative min-w-0 grow font-[520]">
          <Name of={isRest ? rest : name} />
        </span>
        {value === null ? (
          <Skeleton className="h-4 w-14 bg-white/25" />
        ) : (
          <b className="relative font-[660]">{count(value)}</b>
        )}
        <span className={SHARE}>{share !== null && percent(share)}</span>
      </div>
      <span className={SIDE}>
        <button
          type="button"
          aria-label="Reopen"
          onClick={onResume}
          className={SIDE_BUTTON}
        >
          reopen
        </button>
      </span>
    </div>
  );
}
