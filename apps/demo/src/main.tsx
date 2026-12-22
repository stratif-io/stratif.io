import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createBrowserRouter } from "react-router-dom";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ToastProvider } from "@/components/ui/toast-provider";
import { AnalyticsProvider, type AnalyticsAdapter } from "@/lib/analytics";
import { queryClient } from "@/lib/api";
import { reloadOnNewVersion } from "@/lib/new-version";
import { routes } from "./routes";
import "./index.css";

declare global {
  interface Window {
    umami?: AnalyticsAdapter;
  }
}

/** Umami only listens on demo.stratif.io (see index.html). */
const umami: AnalyticsAdapter = {
  track: (event, props) => window.umami?.track(event, props),
  page: (path) => window.umami?.track(path),
};

reloadOnNewVersion();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        <AnalyticsProvider adapter={umami}>
          <RouterProvider router={createBrowserRouter(routes)} />
          <ToastProvider />
        </AnalyticsProvider>
      </ErrorBoundary>
    </QueryClientProvider>
  </StrictMode>,
);
