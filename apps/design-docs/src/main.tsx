import "./index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ToastProvider, TooltipProvider } from "@stratif-io/design-system";
import { DesignSystemPage } from "./DesignSystemPage";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <TooltipProvider>
      <ToastProvider />
      <DesignSystemPage />
    </TooltipProvider>
  </StrictMode>,
);
