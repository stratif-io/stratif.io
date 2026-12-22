import { BookOpen, Home, MessageSquare } from "lucide-react";
import { Navigate, type RouteObject } from "react-router-dom";
import { RootLayout } from "@/App";
import { DashboardLayout } from "@/components/layout";
import { pages } from "@/pages";

const openTab = (url: string) => window.open(url, "_blank", "noopener");

const links = [
  {
    key: "site",
    label: "stratif.io",
    icon: <Home size={16} aria-hidden />,
    onClick: () => window.location.assign("https://stratif.io"),
  },
  {
    key: "docs",
    label: "Docs",
    icon: <BookOpen size={16} aria-hidden />,
    onClick: () => openTab("https://docs.stratif.io"),
  },
  {
    key: "feedback",
    label: "Share feedback",
    icon: <MessageSquare size={16} aria-hidden />,
    onClick: () => openTab("https://stratif.io/#feedback"),
  },
];

/** The only connection is read-only: there is nothing to configure. */
const isConnections = ({ path }: { path: string }) =>
  path.startsWith("/connections");

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      {
        element: (
          <DashboardLayout
            hidden={["/connections"]}
            footerSections={[{ label: "", items: links }]}
          />
        ),
        children: pages.filter((page) => !isConnections(page)),
      },
      { path: "*", element: <Navigate to="/dashboard" replace /> },
    ],
  },
];
