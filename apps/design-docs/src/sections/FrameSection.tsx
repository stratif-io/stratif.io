import { useState } from "react";
import {
  AppHeader,
  AppSidebar,
  Button,
  PageHeader,
  SectionHeader,
  SidebarButton,
} from "@stratif-io/design-system";
import {
  Database,
  LayoutDashboard,
  MousePointerClick,
  Route,
  Split,
  TrendingUp,
  User,
  Users,
} from "lucide-react";
import { ComponentRow, ComponentSection } from "../components/ComponentSection";

/** Those that have an icon fold. */
const SECTIONS = [
  { label: "", pages: [{ name: "Overview", Icon: LayoutDashboard }] },
  {
    label: "Audience",
    icon: <Users size={16} />,
    pages: [
      { name: "Sources", Icon: Split },
      { name: "People", Icon: User },
    ],
  },
  {
    label: "Behavior",
    icon: <MousePointerClick size={16} />,
    pages: [
      { name: "Trends", Icon: TrendingUp },
      { name: "Paths", Icon: Route },
    ],
  },
];

function SidebarDemo() {
  const [page, setPage] = useState("Overview");
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div className="flex h-[340px] w-full overflow-hidden rounded-xl border">
      <AppSidebar
        sections={SECTIONS.map(({ pages, ...section }) => ({
          ...section,
          items: pages.map(({ name, Icon }) => ({
            key: name,
            label: name,
            icon: <Icon size={16} />,
            active: name === page,
            onClick: () => setPage(name),
          })),
        }))}
        collapsed={collapsed}
        onCollapse={setCollapsed}
        brand={!collapsed && <b>stratif.io</b>}
        footer={
          <SidebarButton
            icon={<Database size={16} />}
            label="Product warehouse"
            note="DuckDB"
            collapsed={collapsed}
          />
        }
      />
      <PageHeader title={page} className="p-6" />
    </div>
  );
}

export function FrameSection() {
  return (
    <ComponentSection id="frame" title="Frame">
      <ComponentRow label="AppSidebar, SidebarButton">
        <SidebarDemo />
      </ComponentRow>

      <ComponentRow label="AppHeader">
        <div className="w-full overflow-hidden rounded-xl border">
          <AppHeader title="Event Simulator" onMenuClick={() => {}}>
            <Button size="sm">Generate</Button>
          </AppHeader>
        </div>
      </ComponentRow>

      <ComponentRow label="PageHeader">
        <PageHeader
          title="Every query that ran"
          subtitle="The latest first, with the time it took."
        />
      </ComponentRow>

      <ComponentRow label="SectionHeader">
        <SectionHeader
          title="Event properties"
          subtitle="The columns that a question can use."
        />
      </ComponentRow>
    </ComponentSection>
  );
}
