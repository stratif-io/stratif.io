import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Check, X } from "lucide-react";
import { count } from "../../lib/format";
import { finder } from "../../lib/search";
import { cn } from "../../lib/utils";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./command";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { AddWord, Word } from "./sentence";
import { Spinner } from "./spinner";
import { ValueIcon, type IconName } from "./value";

export interface WordOption {
  value: string;
  label: string;
  /** Said on the right: "1,204 people". */
  note?: string;
  /** The colour of this value in the figures. */
  colour?: string;
  icon?: IconName;
  /** Options that go together share a heading. */
  group?: string;
}

/** Something else to do, at the bottom of a menu: "Remove this step". */
export interface WordAction {
  label: string;
  /** For what is true or not: "People can skip it". */
  isOn?: boolean;
  onSelect: () => void;
}

interface WordPopoverProps {
  /** What the word stands for: "Country". */
  name: string;
  /** What the sentence says now. Without it, the button is a "+". */
  word?: string;
  icon?: IconName;
  /** What follows at once, a comma for instance: no line starts with it. */
  end?: ReactNode;
  className?: string;
  children: (close: () => void) => ReactNode;
}

/** A word that opens anything. */
export function WordPopover({
  name,
  word,
  icon,
  end,
  className,
  children,
}: WordPopoverProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <span className="whitespace-nowrap">
        <PopoverTrigger asChild>
          {word === undefined ? (
            <AddWord name={name} />
          ) : (
            <Word name={name} icon={icon}>
              {word}
            </Word>
          )}
        </PopoverTrigger>
        {end}
      </span>
      <PopoverContent
        align="start"
        alignOffset={-10}
        sideOffset={8}
        collisionPadding={12}
        className={cn(
          "max-h-[var(--radix-popover-content-available-height)] w-auto min-w-[236px] max-w-[calc(100vw-24px)] overflow-y-auto p-0",
          className,
        )}
      >
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  );
}

export interface WordMenuProps {
  name: string;
  word?: string;
  end?: ReactNode;
  options: WordOption[];
  /** The options in use. In a menu of `several`, none means the option "". */
  values: string[];
  onChange: (values: string[]) => void;
  /** Several options at once: a click takes one, its box adds it. */
  several?: boolean;
  loading?: boolean;
  /** The list is not the whole story: what is typed is an option too. */
  open?: boolean;
  /** Somebody else does the search, and changes the options. */
  onSearch?: (query: string) => void;
  last?: WordAction[];
}

const MANY = 8; // from here on, searching is faster than reading
const SHOWN = 100;
const key = (value: string) => `=${value}`; // cmdk takes "" for nothing

/** A word of the sentence, and the others that could take its place. */
export function WordMenu({ name, word, end, ...menu }: WordMenuProps) {
  return (
    <WordPopover name={name} word={word} end={end}>
      {(close) => <WordOptions {...menu} name={name} close={close} />}
    </WordPopover>
  );
}

export interface WordOptionsProps extends Omit<WordMenuProps, "word" | "end"> {
  close: () => void;
}

/** The menu alone, for a popover that shows other things too. */
export function WordOptions({
  name,
  options,
  values,
  onChange,
  several = false,
  loading = false,
  open = false,
  onSearch,
  last = [],
  close,
}: WordOptionsProps) {
  const isOn = (value: string) =>
    several && value === "" ? values.length === 0 : values.includes(value);
  const [query, setQuery] = useState("");
  const [lit, setLit] = useState(
    key((options.find((o) => isOn(o.value)) ?? options[0])?.value ?? ""),
  );

  const searchable = Boolean(onSearch) || options.length > MANY;
  const start = useRef<HTMLInputElement & HTMLDivElement>(null);
  useEffect(
    () => start.current?.focus({ preventScroll: true }),
    [searchable], // the field comes with the options
  );
  const written = query.trim();
  const isWanted = finder(onSearch ? "" : written);
  const wanted = options.filter(({ label }) => isWanted(label));
  const all = wanted.filter(({ value }) => !value).length; // "all countries" is not one of them
  const found = wanted.slice(0, all + SHOWN);
  const many = wanted.length - all;
  if (open && written && !options.some((option) => option.value === written))
    found.push({ value: written, label: written, note: "as written" });
  const groups = [...new Set(found.map((option) => option.group ?? ""))];

  const take = (value: string) => {
    onChange(several && value === "" ? [] : [value]);
    close();
  };
  const toggle = (value: string) => {
    if (value === "") return onChange([]);
    onChange(
      isOn(value) ? values.filter((v) => v !== value) : [...values, value],
    );
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const spaceBar = event.key === " " && !written;
    const shiftEnter = event.key === "Enter" && event.shiftKey;
    if (!several || (!spaceBar && !shiftEnter)) return;
    event.preventDefault();
    toggle(lit.slice(1));
  };

  return (
    <Command
      ref={searchable ? undefined : start}
      shouldFilter={false}
      loop
      label={name}
      value={lit}
      onValueChange={setLit}
      onKeyDown={onKeyDown}
      className="h-auto outline-none"
    >
      {searchable && (
        <CommandInput
          ref={start}
          value={query}
          onValueChange={(text) => {
            setQuery(text);
            onSearch?.(text.trim());
          }}
          placeholder="Find…"
        />
      )}
      <CommandList>
        {loading ? (
          <Spinner className="mx-auto my-4" />
        ) : (
          <CommandEmpty>Nothing by that name</CommandEmpty>
        )}
        {groups.map((group) => (
          <CommandGroup key={group} heading={group || undefined}>
            {found
              .filter((option) => (option.group ?? "") === group)
              .map((option) => (
                <CommandItem
                  key={option.value}
                  value={key(option.value)}
                  onSelect={() => take(option.value)}
                  aria-checked={isOn(option.value)}
                  className="gap-2.5"
                >
                  {several && option.value !== "" && (
                    <Box
                      on={isOn(option.value)}
                      value={option.value}
                      onToggle={toggle}
                    />
                  )}
                  {option.colour && (
                    <i
                      className="size-[9px] shrink-0 rounded-[2px]"
                      style={{ background: option.colour }}
                    />
                  )}
                  {option.icon && <ValueIcon name={option.icon} />}
                  <span className="min-w-0 truncate">{option.label}</span>
                  <span className="ml-auto flex shrink-0 items-center gap-2 pl-4 text-[12.5px] font-normal text-faint">
                    {option.note}
                    {isOn(option.value) && !(several && option.value) && (
                      <Check
                        aria-hidden="true"
                        className="size-4 text-foreground"
                      />
                    )}
                  </span>
                </CommandItem>
              ))}
          </CommandGroup>
        ))}
      </CommandList>
      {many > SHOWN && (
        <p className="px-4 pb-2.5 pt-1.5 text-[12.5px] text-faint">
          {`The first ${SHOWN} of ${open ? "more than " : ""}${count(many)}`}
        </p>
      )}
      {last.length > 0 && (
        <div className="mx-1.5 mb-1.5 grid" onKeyDown={keepPress}>
          {last.map(({ label, isOn, onSelect }) => (
            <button
              key={label}
              type="button"
              aria-pressed={isOn}
              onClick={() => {
                onSelect();
                close();
              }}
              className="flex min-h-[34px] items-center gap-2.5 rounded-md px-2.5 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground max-desk:min-h-11"
            >
              {isOn === undefined ? (
                <X className="size-4" aria-hidden="true" />
              ) : (
                <Tick on={isOn} />
              )}
              {label}
            </button>
          ))}
        </div>
      )}
    </Command>
  );
}

/** The list takes the option that is lit with these keys. Here, they press the button. */
function keepPress(event: KeyboardEvent) {
  if (event.key === "Enter" || event.key === " ") event.stopPropagation();
}

/** Adds the value to the others, where a click on its line would replace them. */
function Box({
  on,
  value,
  onToggle,
}: {
  on: boolean;
  value: string;
  onToggle: (value: string) => void;
}) {
  return (
    <span
      data-testid={`box-${value}`}
      title={on ? "Take it away" : "Add it to the others"}
      onClick={(event) => {
        event.stopPropagation();
        onToggle(value);
      }}
      className="-my-2 -ml-2.5 grid shrink-0 cursor-pointer place-items-center py-2 pl-2.5"
    >
      <Tick on={on} />
    </span>
  );
}

function Tick({ on }: { on: boolean }) {
  return (
    <span
      className={cn(
        "grid size-4 place-items-center rounded-[4px] border-[1.5px] transition-colors",
        on
          ? "border-foreground bg-foreground text-background"
          : "border-mark hover:border-foreground",
      )}
    >
      {on && <Check className="size-3" strokeWidth={3} aria-hidden="true" />}
    </span>
  );
}
