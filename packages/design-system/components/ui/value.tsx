import {
  AppWindow,
  Bot,
  CircleDashed,
  Clock,
  Cpu,
  FileText,
  Flag,
  Gamepad2,
  Globe,
  Languages,
  Laptop,
  Link2,
  Mail,
  MapPin,
  Maximize,
  Megaphone,
  Monitor,
  MonitorSmartphone,
  MousePointerClick,
  Smartphone,
  Tablet,
  Tag,
  Tv,
  User,
  Watch,
  type LucideProps,
} from "lucide-react";
import { fileOf } from "../../lib/icon-files";
import { cn } from "../../lib/utils";

/** The logos that are black, and would be lost on a dark page. */
const BLACK = /\/(apple|github|instagram|medium|openai|x)$/;

/** On its side: standing up, it is a phone. */
const LyingTablet = ({ className, ...props }: LucideProps) => (
  <Tablet className={cn("-rotate-90", className)} {...props} />
);

const LINES = {
  browser: AppWindow,
  campaign: Megaphone,
  computer: Monitor,
  console: Gamepad2,
  country: Flag,
  device: MonitorSmartphone,
  event: MousePointerClick,
  language: Languages,
  laptop: Laptop,
  mail: Mail,
  nothing: CircleDashed,
  page: FileText,
  person: User,
  phone: Smartphone,
  place: MapPin,
  property: Tag,
  robot: Bot,
  screen: Maximize,
  site: Link2,
  system: Cpu,
  tablet: LyingTablet,
  time: Clock,
  tv: Tv,
  watch: Watch,
  web: Globe,
};

/** A flag or a logo is called by its file: "flags/fr", "logos/chrome". */
export type IconName =
  `flags/${string}` | `logos/${string}` | keyof typeof LINES;

export interface ValueIconProps {
  name: IconName;
  className?: string;
}

/** What a value looks like. It says nothing: the name is always written beside it. */
export function ValueIcon({ name, className }: ValueIconProps) {
  if (name in LINES) {
    const Line = LINES[name as keyof typeof LINES];
    return (
      <Line
        aria-hidden="true"
        className={cn("size-4 shrink-0 text-muted-foreground", className)}
      />
    );
  }
  const file = fileOf(name);
  if (!file) return null;
  return (
    <img
      src={file}
      alt=""
      loading="lazy"
      className={cn(
        "size-4 shrink-0 object-contain",
        // Half of the flag of Poland is as white as the page.
        name.startsWith("flags/") &&
          "rounded-full outline-1 -outline-offset-1 outline-foreground/10",
        BLACK.test(name) && "dark:invert",
        className,
      )}
    />
  );
}

export interface ValueProps {
  icon?: IconName;
  /** As people read it. */
  children: string;
}

/** A value, with what it looks like when it has a look: [flag] France. */
export function Value({ icon, children }: ValueProps) {
  if (!icon) return children;
  return (
    <span className="inline-flex max-w-full items-center gap-2 align-bottom">
      <ValueIcon name={icon} />
      <span title={children} className="min-w-0 truncate">
        {children}
      </span>
    </span>
  );
}
