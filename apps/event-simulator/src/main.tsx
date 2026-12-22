import { StrictMode, type JSX } from "react";
import ReactDOM from "react-dom/client";
import { AudiencePage } from "./features/audience/AudiencePage";
import { RetentionPage } from "./features/retention/RetentionPage";
import { SessionPage } from "./features/session/SessionPage";
import { StoriesPage } from "./features/stories/StoriesPage";
import "./index.css";
import "katex/dist/katex.min.css";

const PAGES: Record<string, JSX.Element> = {
  "/retention": <RetentionPage />,
  "/active-users": <AudiencePage />,
  "/session": <SessionPage />,
};

ReactDOM.createRoot(document.getElementById("root")!).render(
  <StrictMode>{PAGES[window.location.pathname] ?? <StoriesPage />}</StrictMode>,
);
