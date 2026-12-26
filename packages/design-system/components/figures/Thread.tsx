import {
  Children,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { count, percent } from "../../lib/format";
import { AIM, HOLE, SEWN } from "../../lib/sew";
import { staysStill } from "../../lib/use-tween";
import { cn } from "../../lib/utils";
import { Skeleton } from "../ui/skeleton";
import { ValueIcon, type IconName } from "../ui/value";
import { Name } from "./Name";
import { Seam } from "./Seam";

const FOLDS = 400; // milliseconds, as the class below
const FOLD = "duration-[400ms] ease-[cubic-bezier(.45,0,.2,1)]";
/** Opens and closes what it contains, whatever its height. */
const DRAWER = cn(
  "grid transition-[grid-template-rows,opacity,visibility]",
  FOLD,
);
const OPEN = "grid-rows-[1fr]";
const SHUT = "invisible grid-rows-[0fr] opacity-0";
const LINK =
  "text-left text-[14px] font-medium text-muted-foreground underline decoration-mark decoration-[1.5px] underline-offset-[5px] transition-colors hover:text-foreground hover:decoration-foreground";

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

  useEffect(() => {
    const isMore = lines > known.current;
    known.current = lines;
    if (!isMore) return;
    const calm = staysStill();
    const show = () => {
      const last = cloth.current?.lastElementChild;
      const isTall = last && last.clientHeight > 0.8 * window.innerHeight;
      last?.scrollIntoView?.({
        behavior: calm ? "auto" : "smooth",
        block: isTall ? "start" : "nearest",
      });
    };
    const timer = setTimeout(show, calm ? 0 : FOLDS);
    return () => clearTimeout(timer);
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
  /** The part that the next line goes on with: these people, or everybody else. */
  kept?: { id: string; value: number; isRest?: boolean };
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
        "relative grid scroll-my-6 grid-cols-[minmax(0,1fr)] rounded-[14px] bg-cloth transition-[padding] max-desk:pl-[42px] max-desk:pr-4",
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
        {others && !isFolded && (
          <button
            type="button"
            onClick={others.onSelect}
            className={cn(LINK, "mt-2.5 max-desk:min-h-11 desk:text-right")}
          >
            {others.label}
          </button>
        )}
      </div>
      <div className="min-w-0 max-desk:mt-3 desk:col-start-3">
        {!isFolded && (
          <div className="-mt-1.5 mb-3 flex flex-wrap items-center gap-x-[18px] gap-y-1.5">
            <Looks looks={looks} look={look} onLook={onLook} />
            {more}
          </div>
        )}
        {finding === null ? (
          <>
            <span className="sr-only">Asking your warehouse</span>
            <Skeleton className="mb-3.5 mt-1 h-5 w-[min(420px,90%)] bg-selected" />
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
        {figure && (
          <div
            aria-hidden={isFolded}
            className={cn(DRAWER, isFolded ? SHUT : OPEN)}
          >
            <div className={cn("min-h-0 overflow-hidden", fade)}>{figure}</div>
          </div>
        )}
        <Parts
          parts={parts}
          all={value ?? 0}
          kept={kept}
          onKeep={onKeep}
          onResume={onResume}
          isDrawn={Boolean(figure)}
          className={fade}
        />
        {note && !isFolded && (
          <p className={cn("mt-2.5 text-[13.5px] text-faint", fade)}>{note}</p>
        )}
      </div>
    </li>
  );
}

function Looks({
  looks,
  look,
  onLook,
}: Pick<ThreadLineProps, "looks" | "look" | "onLook">) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const tabs = [...event.currentTarget.querySelectorAll("button")];
    const at = tabs.indexOf(event.target as HTMLButtonElement);
    const next = tabs[(at + step + tabs.length) % tabs.length];
    next.focus();
    next.click();
  };
  return (
    <div
      role="tablist"
      aria-label="Look at these people"
      onKeyDown={onKeyDown}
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

function Parts({
  parts,
  all,
  kept,
  onKeep,
  onResume,
  isDrawn,
  className,
}: Pick<ThreadLineProps, "parts" | "kept" | "onKeep" | "onResume"> & {
  /** How many people there are. */
  all: number;
  isDrawn: boolean;
  className?: string;
}) {
  const [isWhole, setWhole] = useState(false);
  if (!parts)
    return kept ? null : (
      <div className="grid gap-1.5">
        {[70, 45, 30].map((width) => (
          <Skeleton
            key={width}
            className="h-10 bg-selected"
            style={{ width: `${width}%` }}
          />
        ))}
      </div>
    );

  const isKept = ({ id }: ThreadPart) => id === kept?.id;
  const always = parts.filter(({ isLast }) => isLast).length;
  const shown = parts.filter(
    (part, i) => isWhole || i < FIRST - always || part.isLast || isKept(part),
  );
  const most = Math.max(...shown.map(({ value }) => value));
  return (
    <>
      <ul className={cn("-mt-1.5", className)}>
        {shown.map((part) => {
          const isShut = kept ? !isKept(part) : isDrawn;
          return (
            <li
              key={part.id}
              aria-hidden={isShut}
              className={cn(DRAWER, isShut ? SHUT : OPEN)}
            >
              <div className="min-h-0 overflow-hidden">
                {isKept(part) ? (
                  <Kept part={part} {...kept!} all={all} onResume={onResume} />
                ) : (
                  <Part
                    part={part}
                    width={part.value / most}
                    all={all}
                    onKeep={(isRest) => onKeep(part.id, isRest)}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {!kept && !isDrawn && shown.length < parts.length && (
        <button
          type="button"
          onClick={() => setWhole(true)}
          className={cn(LINK, "mt-2.5 max-desk:min-h-11")}
        >
          See {count(parts.length - shown.length)} more
        </button>
      )}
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
  all,
  onKeep,
}: {
  part: ThreadPart;
  width: number;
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
            "absolute inset-y-0 left-0 transition-colors duration-150",
            hot
              ? "bg-hot/20 group-hover/part:bg-hot/40"
              : "bg-data/15 group-hover/part:bg-data/35",
          )}
          style={{ width: `${100 * width}%` }}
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
  value: number;
  isRest?: boolean;
  all: number;
  onResume: () => void;
}) {
  return (
    <div className="mt-1.5 flex gap-1.5">
      <div {...SEWN} className={cn(ROW, "bg-data-solid text-white")}>
        {icon && !isRest && (
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-white">
            <ValueIcon
              name={icon}
              className="size-3.5 text-[#0a0b0d] dark:invert-0"
            />
          </span>
        )}
        <span className="min-w-0 grow font-[520]">
          <Name of={isRest ? rest : name} />
        </span>
        <b className="font-[660]">{count(value)}</b>
        <span className={SHARE}>{percent(all ? value / all : 0)}</span>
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
