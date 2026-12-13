import { createVitestConfig } from "@pziel/pureui/vitest";
import { mergeConfig } from "vitest/config";

export default mergeConfig(
  createVitestConfig({
    appUrl: import.meta.url,
    inlineDeps: ["codemirror-json-schema"],
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.{test,spec}.{ts,tsx}"],
  }),
  // The full suite runs ~300s of CPU-bound jsdom files in parallel; the 5s
  // default timed out tests that finish in well under a second alone.
  { test: { testTimeout: 30_000 } },
);
