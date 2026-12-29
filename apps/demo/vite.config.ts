import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import svgr from "vite-plugin-svgr";
import { defineConfig } from "vitest/config";

const at = (name: string) => path.resolve(import.meta.dirname, name);

export default defineConfig({
  plugins: [react(), svgr(), tailwindcss()],
  // stratif.io itself, as its own files import it.
  resolve: { alias: { "@": at("../analytics/frontend") } },
  publicDir: at("../analytics/public"),
  server: {
    port: 5175,
    proxy: Object.fromEntries(
      ["/api", "/openapi.json"].map((path) => [path, "http://127.0.0.1:8020"]),
    ),
    fs: { allow: [at("../..")] },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: [at("../analytics/frontend/test/setup.ts")],
    testTimeout: 20_000, // a busy computer is not a failure
  },
});
