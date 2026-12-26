import {
  forwardRef,
  Fragment,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from "react";
import { ChevronRight, PanelLeft } from "lucide-react";
import { isForBrowser } from "../../lib/is-for-browser";
import { cn } from "../../lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./tooltip";

export interface SidebarItem {
  key: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
  onClick: () => void;
  /** Where it goes, for those who open it in a new tab. */
  href?: string;
  badge?: string;
  sparkline?: string;
  children?: SidebarItem[];
  expanded?: boolean;
  onToggleExpand?: () => void;
}

export interface SidebarSection {
  label: string;
  /** With one, the section folds as long as none of its items is active. */
  icon?: ReactNode;
  items: SidebarItem[];
}

type ItemWrapper = (item: SidebarItem, button: ReactNode) => ReactNode;

export interface AppSidebarProps {
  sections: SidebarSection[];
  collapsed: boolean;
  onCollapse: (v: boolean) => void;
  brand?: ReactNode;
  /** Items at the bottom, above the footer. */
  footerSections?: SidebarSection[];
  /** The very bottom, collapsed or not: `SidebarButton`s fit there. */
  footer?: ReactNode;
  className?: string;
  itemWrapper?: ItemWrapper;
}

export function AppSidebar({
  sections,
  collapsed,
  onCollapse,
  brand,
  footerSections = [],
  footer,
  className,
  itemWrapper,
}: AppSidebarProps) {
  const list = (all: SidebarSection[]) =>
    all.map((section, i) => (
      <div
        key={section.label || i}
        role={section.label ? "group" : undefined}
        aria-label={section.label || undefined}
        className="grid gap-0.5"
      >
        {section.icon ? (
          <Fold {...section} collapsed={collapsed} />
        ) : (
          <>
            {!collapsed && section.label && (
              <p className="px-2.5 pb-1 text-[12.5px] text-faint">
                {section.label}
              </p>
            )}
            {section.items.map((item) => (
              <SidebarNavItem
                key={item.key}
                item={item}
                collapsed={collapsed}
                itemWrapper={itemWrapper}
              />
            ))}
          </>
        )}
      </div>
    ));
  const folds = !collapsed && sections.some(({ icon }) => icon);

  return (
    <aside
      data-testid="app-sidebar"
      className={cn(
        "group/sidebar flex h-full shrink-0 flex-col overflow-y-auto overflow-x-hidden bg-background px-3 pb-3.5 pt-[18px] transition-[width] duration-200",
        collapsed
          ? "w-[var(--sidebar-collapsed)] px-2.5"
          : "w-[var(--sidebar-expanded)]",
        className,
      )}
    >
      <div
        className={cn(
          "mb-[22px] flex shrink-0 items-center gap-2",
          collapsed ? "flex-col" : "pl-2.5",
        )}
      >
        {brand && <div className="min-w-0 flex-1">{brand}</div>}
        <button
          type="button"
          onClick={() => onCollapse(!collapsed)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand" : "Collapse"}
          className={cn(
            "ml-auto grid size-7 shrink-0 place-items-center rounded-md text-faint transition hover:bg-accent hover:text-foreground focus-visible:opacity-100 max-desk:hidden",
            collapsed ? "ml-0" : "opacity-0 group-hover/sidebar:opacity-100",
          )}
        >
          <PanelLeft className="size-4" aria-hidden="true" />
        </button>
      </div>

      <TooltipProvider delayDuration={0}>
        <nav className={cn("grid", folds ? "gap-1.5" : "gap-4")}>
          {list(sections)}
        </nav>
        <div className="mt-auto grid gap-1 pt-6">
          {list(footerSections)}
          {footer}
        </div>
      </TooltipProvider>
    </aside>
  );
}

interface WayProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  href?: string;
}

/** A link when it has an address, that a new tab can open. Else a button. */
const Way = forwardRef<HTMLButtonElement, WayProps>(
  ({ href, onClick, ...props }, ref) => {
    // To the types, a link takes the props of a button.
    const Line = (href ? "a" : "button") as "button";
    return (
      <Line
        ref={ref}
        {...(href ? { href } : { type: "button" })}
        onClick={(event) => {
          if (href && isForBrowser(event)) return;
          if (href) event.preventDefault();
          onClick?.(event);
        }}
        {...props}
      />
    );
  },
);
Way.displayName = "Way";

export interface SidebarButtonProps extends WayProps {
  icon: ReactNode;
  label: string;
  /** A second line, smaller. */
  note?: ReactNode;
  badge?: ReactNode;
  active?: boolean;
  /** Only room for the icon. */
  collapsed?: boolean;
}

/** One line of the sidebar. */
export const SidebarButton = forwardRef<HTMLButtonElement, SidebarButtonProps>(
  (
    { icon, label, note, badge, active, collapsed, className, ...props },
    ref,
  ) => (
    <Way
      ref={ref}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? label : undefined}
      className={cn(
        LINE,
        "w-full text-left",
        collapsed && "justify-center px-0",
        active
          ? "bg-selected font-semibold text-foreground"
          : cn(QUIET, "aria-expanded:bg-accent aria-expanded:text-foreground"),
        className,
      )}
      {...props}
    >
      <Icon>{icon}</Icon>
      {!collapsed && (
        <span className="min-w-0 flex-1">
          <span className="block truncate">{label}</span>
          {note && <Note>{note}</Note>}
        </span>
      )}
      {!collapsed && badge}
    </Way>
  ),
);
SidebarButton.displayName = "SidebarButton";

const LINE =
  "flex min-h-8 items-center gap-[11px] rounded-[7px] px-2.5 py-1 text-sm transition-colors max-desk:min-h-11 max-desk:text-base";
const QUIET =
  "font-medium text-muted-foreground hover:bg-accent hover:text-foreground";

const Icon = ({ children }: { children: ReactNode }) => (
  <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center">
    {children}
  </span>
);

/** The margin is for the ring of what has the focus in it, that would be cut. */
const Note = ({ children }: { children: ReactNode }) => (
  <span className="-m-1 block truncate p-1 text-xs font-normal text-faint">
    {children}
  </span>
);

/** A section in two lines, that opens with one of its pages. Its name leads to the first one. */
function Fold({
  label,
  icon,
  items,
  collapsed,
}: SidebarSection & { collapsed: boolean }) {
  const isOpen = items.some(({ active }) => active);
  const first = { ...items[0], key: label, label, icon };

  if (collapsed)
    return (isOpen ? items : [first]).map((item) => (
      <SidebarNavItem key={item.key} item={item} collapsed />
    ));
  if (isOpen)
    return (
      <>
        <SidebarButton
          icon={icon}
          label={label}
          href={first.href}
          onClick={first.onClick}
          className="text-foreground"
        />
        {items.map(({ key, label, active, href, onClick }) => (
          <SidebarButton
            key={key}
            icon={null}
            {...{ label, active, href, onClick }}
            className="min-h-[30px]"
          />
        ))}
      </>
    );
  return (
    <div className={cn(LINE, QUIET, "relative")}>
      <Icon>{icon}</Icon>
      <span className="min-w-0 flex-1">
        {/* It covers the two lines, under the names of the pages. */}
        <Way
          href={first.href}
          onClick={first.onClick}
          className="block w-full truncate text-left after:absolute after:inset-0"
        >
          {label}
        </Way>
        <Note>
          {items.map(({ key, label, href, onClick }, i) => (
            <Fragment key={key}>
              {i > 0 && ", "}
              <Way
                href={href}
                onClick={onClick}
                className="relative hover:text-foreground hover:underline"
              >
                {label}
              </Way>
            </Fragment>
          ))}
        </Note>
      </span>
    </div>
  );
}

function SidebarNavItem({
  item,
  collapsed,
  itemWrapper,
  indent = false,
}: {
  item: SidebarItem;
  collapsed: boolean;
  itemWrapper?: ItemWrapper;
  indent?: boolean;
}) {
  const button = (
    <SidebarButton
      icon={item.icon}
      label={item.label}
      note={indent ? item.badge : undefined}
      badge={
        indent ? (
          item.sparkline && <Spark points={item.sparkline} />
        ) : item.badge ? (
          <span className="shrink-0 text-xs font-normal text-faint">
            {item.badge}
          </span>
        ) : undefined
      }
      active={item.active}
      collapsed={collapsed}
      href={item.href}
      onClick={item.onClick}
      className={indent ? "pl-5" : undefined}
    />
  );

  if (collapsed)
    return (
      <Tooltip>
        {/* The button itself: a wrapper may be a popover that needs to own it. */}
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="right">{item.label}</TooltipContent>
      </Tooltip>
    );

  const line = itemWrapper ? itemWrapper(item, button) : button;
  const { children = [], expanded, onToggleExpand } = item;
  return (
    <>
      {children.length > 0 && onToggleExpand ? (
        <div className="flex items-center gap-0.5">
          <div className="min-w-0 flex-1">{line}</div>
          <button
            type="button"
            onClick={(event: MouseEvent) => {
              event.stopPropagation();
              onToggleExpand();
            }}
            aria-label={`${expanded ? "Collapse" : "Expand"} ${item.label}`}
            className="grid size-6 shrink-0 place-items-center rounded-md text-faint transition-colors hover:bg-accent hover:text-foreground"
          >
            <ChevronRight
              aria-hidden="true"
              className={cn(
                "size-3.5 transition-transform duration-150",
                expanded && "rotate-90",
              )}
            />
          </button>
        </div>
      ) : (
        line
      )}
      {expanded &&
        children.map((child) => (
          <SidebarNavItem
            key={child.key}
            item={child}
            collapsed={collapsed}
            itemWrapper={itemWrapper}
            indent
          />
        ))}
    </>
  );
}

function Spark({ points }: { points: string }) {
  return (
    <svg
      viewBox="0 0 52 28"
      width={28}
      height={28}
      aria-hidden="true"
      className="shrink-0 fill-none stroke-data"
    >
      <polyline points={points} strokeWidth={2} />
    </svg>
  );
}
