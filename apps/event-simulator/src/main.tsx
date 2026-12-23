import { StrictMode, type JSX } from "react";
import ReactDOM from "react-dom/client";
import { PlayPage } from "./features/play/PlayPage";
import { StoriesPage } from "./features/stories/StoriesPage";
import "./index.css";
import "katex/dist/katex.min.css";

const PAGES: Record<string, JSX.Element> = {
  "/play": <PlayPage />,
};

ReactDOM.createRoot(document.getElementById("root")!).render(
  <StrictMode>{PAGES[window.location.pathname] ?? <StoriesPage />}</StrictMode>,
);
