import { useState } from "react";
import {
  AppHeader,
  AppSidebar,
  Button,
  PageHeader,
  SectionHeader,
  SidebarButton,
} from "@stratif-io/design-system";
import { Database, LayoutDashboard, TrendingUp, Users } from "lucide-react";
import { ComponentRow, ComponentSection } from "../components/ComponentSection";

const PAGES = [
  { name: "Overview", Icon: LayoutDashboard },
  { name: "Trends", Icon: TrendingUp },
  { name: "People", Icon: Users },
];

function SidebarDemo() {
  const [page, setPage] = useState("Overview");
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div className="flex h-[340px] w-full overflow-hidden rounded-xl border">
      <AppSidebar
        sections={[
          {
            label: "",
            items: PAGES.map(({ name, Icon }) => ({
              key: name,
              label: name,
              icon: <Icon size={16} />,
              active: name === page,
              onClick: () => setPage(name),
            })),
          },
        ]}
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
