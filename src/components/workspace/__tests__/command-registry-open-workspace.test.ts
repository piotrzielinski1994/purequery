import { describe, expect, it } from "vitest";

import { PALETTE_COMMANDS } from "@/components/workspace/command-registry";

describe("Open workspace palette command", () => {
  const command = () =>
    PALETTE_COMMANDS.find((def) => def.id === "open-workspace");

  // AC-001 - behavior: it is always available (needs no active table/tab)
  it("should always be visible", () => {
    expect(
      command()?.when({
        openTabCount: 0,
        isSplitView: false,
        isTableActive: false,
        hasTreeSelection: false,
        canGoBack: false,
        canGoForward: false,
        paneCount: 1,
        nodeTargetKind: null,
        isManualCommit: false,
      }),
    ).toBe(true);
  });
});
