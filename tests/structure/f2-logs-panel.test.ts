// @vitest-environment node
import { describe, expect, it } from "vitest";
import { existing, filesMatching } from "./scan";

describe("F2 purequery uses the pureui LogsPanel", () => {
  // AC-017 - structure: the app log stream port is gone
  it("should not keep the app log stream module if pureui owns the log stream port", () => {
    expect(
      existing([
        "src/lib/logging/log-stream.ts",
        "src/lib/logging/__tests__/log-stream.test.ts",
      ]),
    ).toEqual([]);
  });

  // AC-017, TC-024 - structure: no app copy of the log row, search input, class maps or stream factory
  it("should not define or import the app log viewer pieces if pureui owns the LogsPanel", () => {
    expect(
      filesMatching(
        /\bLogLineRow\b|\bLogSearchInput\b|\bLEVEL_BADGE_CLASS\b|\bSEARCH_SEGMENT_CLASS\b|\bcreateTauriLogStream\b|lib\/logging\/log-stream\b(?!-for-env)/,
        ["src", "tests"],
      ),
    ).toEqual([]);
  });
});
