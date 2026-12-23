import {
  forwardRef,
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
      <div key={section.label || i} className="grid gap-0.5">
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
      </div>
    ));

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
        <nav className="grid gap-4">{list(sections)}</nav>
        <div className="mt-auto grid gap-1 pt-6">
          {list(footerSections)}
          {footer}
        </div>
      </TooltipProvider>
    </aside>
  );
}

export interface SidebarButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: ReactNode;
  label: string;
  /** A second line, smaller. */
  note?: ReactNode;
  badge?: ReactNode;
  active?: boolean;
  /** Only room for the icon. */
  collapsed?: boolean;
  href?: string;
}

/** One line of the sidebar. */
export const SidebarButton = forwardRef<HTMLButtonElement, SidebarButtonProps>(
  (
    {
      icon,
      label,
      note,
      badge,
      active,
      collapsed,
      href,
      className,
      onClick,
      ...props
    },
    ref,
  ) => {
    // To the types, a link takes the props of a button.
    const Line = (href ? "a" : "button") as "button";
    return (
      <Line
        ref={ref}
        {...(href ? { href } : { type: "button" })}
        aria-current={active ? "page" : undefined}
        aria-label={collapsed ? label : undefined}
        className={cn(
          "flex min-h-8 w-full items-center gap-[11px] rounded-[7px] px-2.5 py-1 text-left text-sm transition-colors max-desk:min-h-11 max-desk:text-base",
          collapsed && "justify-center px-0",
          active
            ? "bg-selected font-semibold text-foreground"
            : "font-medium text-muted-foreground hover:bg-accent hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground",
          className,
        )}
        onClick={(event) => {
          if (href && isForBrowser(event)) return;
          if (href) event.preventDefault();
          onClick?.(event);
        }}
        {...props}
      >
        <span
          aria-hidden="true"
          className="grid size-4 shrink-0 place-items-center"
        >
          {icon}
        </span>
        {!collapsed && (
          <span className="min-w-0 flex-1">
            <span className="block truncate">{label}</span>
            {note && (
              <span className="block truncate text-xs font-normal text-faint">
                {note}
              </span>
            )}
          </span>
        )}
        {!collapsed && badge}
      </Line>
    );
  },
);
SidebarButton.displayName = "SidebarButton";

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
