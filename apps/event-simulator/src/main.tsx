import { lazy, StrictMode, Suspense, type JSX } from "react";
import ReactDOM from "react-dom/client";
import { AudiencePage } from "./features/audience/AudiencePage";
import { RetentionPage } from "./features/retention/RetentionPage";
import "./index.css";
import "katex/dist/katex.min.css";

// The former studio, until the pages replace all of it.
const Studio = lazy(() => import("./Studio"));

const PAGES: Record<string, JSX.Element> = {
  "/active-users": <AudiencePage />,
  "/studio": (
    <Suspense>
      <Studio />
    </Suspense>
  ),
};

ReactDOM.createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {PAGES[window.location.pathname] ?? <RetentionPage />}
  </StrictMode>,
);
