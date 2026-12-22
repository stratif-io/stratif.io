import { useEffect, type ReactNode } from "react";
import { Moon, Sun } from "lucide-react";
import { AppHeader, Button, cn } from "@stratif-io/design-system";
import type { useTheme } from "@/hooks/useTheme";

const PAGES = [
  { path: "/", name: "Retention" },
  { path: "/active-users", name: "Active users" },
];

interface Props {
  path: string;
  title: string;
  lead: string;
  theme: ReturnType<typeof useTheme>;
  /** The settings, kept from one page to the other. */
  search: string;
  children: ReactNode;
}

export function PageShell({
  path,
  title,
  lead,
  theme: { theme, toggleTheme },
  search,
  children,
}: Props) {
  useEffect(() => {
    document.title = `${title} · stratif.io`;
  }, [title]);

  return (
    <div className="flex h-dvh flex-col bg-background">
      <AppHeader className="justify-between px-4 sm:px-6">
        <a href="https://stratif.io" className="flex items-center gap-2.5">
          <img src="/favicon-color.svg" alt="" className="h-8 w-8" />
          <img
            src={theme === "dark" ? "/text-dark.svg" : "/text-light.svg"}
            alt="stratif.io"
            className="hidden h-5 w-auto sm:block"
          />
        </a>
        <nav aria-label="Pages" className="ml-3 mr-auto flex gap-1 sm:ml-6">
          {PAGES.map((page) => (
            <a
              key={page.path}
              href={page.path + search}
              aria-current={page.path === path ? "page" : undefined}
              className={cn(
                "whitespace-nowrap rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:text-foreground sm:px-3",
                page.path === path && "bg-accent font-medium text-foreground",
              )}
            >
              {page.name}
            </a>
          ))}
        </nav>
        <Button
          size="sm"
          variant="ghost"
          aria-label={
            theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
          }
          onClick={toggleTheme}
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </Button>
      </AppHeader>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[83rem] px-4 py-3 sm:px-6">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">{lead}</p>
          {children}
        </div>
      </main>
    </div>
  );
}

/** Crowd and settings on the left, maths on the right. */
export const Columns = ({ children }: { children: ReactNode }) => (
  <div className="mt-3 grid items-start gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,1fr)_28rem] lg:grid-rows-[auto_1fr]">
    {children}
  </div>
);

/** On a phone it stays in sight while the formulas scroll. */
export const CrowdArea = ({ children }: { children: ReactNode }) => (
  <section
    aria-label="Crowd"
    className="sticky top-0 z-10 -mx-4 bg-background px-4 py-2 sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:p-0"
  >
    {children}
  </section>
);

export const Maths = ({ children }: { children: ReactNode }) => (
  <section
    aria-label="Maths"
    className="min-w-0 tabular-nums lg:col-start-2 lg:row-span-2 lg:row-start-1"
  >
    {children}
  </section>
);
