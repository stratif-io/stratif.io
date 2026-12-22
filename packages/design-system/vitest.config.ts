import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@\//, replacement: path.resolve(import.meta.dirname) + "/" },
    ],
  },
  test: {
    environment: "jsdom",
    globals: true,
    pool: "threads",
    testTimeout: 20_000, // a busy computer is not a failure
    setupFiles: ["./test/setup.ts"],
  },
});
