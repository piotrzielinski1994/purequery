import { describe, expect, it } from "vitest";

import {
  PALETTE_COMMANDS,
  type PaletteState,
} from "@/components/workspace/command-registry";

const baseState: PaletteState = {
  openTabCount: 1,
  isSplitView: false,
  isTableActive: false,
  hasTreeSelection: false,
  canGoBack: false,
  canGoForward: false,
  paneCount: 1,
  nodeTargetKind: null,
  isManualCommit: false,
};

describe("pane palette commands", () => {
  const visible = (state: PaletteState) =>
    PALETTE_COMMANDS.filter(
      (def) => def.group === "Panes" && def.when(state),
    ).map((def) => def.id);

  it("should offer only splitting with a single pane", () => {
    expect(visible(baseState)).toEqual(["split-pane-right", "split-pane-down"]);
  });

  it("should offer focus moves and close with several panes", () => {
    expect(visible({ ...baseState, paneCount: 2 })).toEqual([
      "split-pane-right",
      "split-pane-down",
      "focus-pane-left",
      "focus-pane-right",
      "focus-pane-up",
      "focus-pane-down",
      "close-pane",
    ]);
  });
});

function splitCommand() {
  const command = PALETTE_COMMANDS.find(
    (def) => def.id === "toggle-split-orientation",
  );
  if (!command) {
    throw new Error("toggle-split-orientation command not registered");
  }
  return command;
}

describe("toggle-split-orientation palette command", () => {
  // The command is gated on a split view; the Script/SQL/Query tabs all set isSplitView, so it must
  // show there and hide elsewhere (regression: it was SQL-only and never appeared on the Script tab).
  it("should be visible when a split view is active", () => {
    expect(splitCommand().when({ ...baseState, isSplitView: true })).toBe(true);
  });

  it("should be hidden when no split view is active", () => {
    expect(splitCommand().when({ ...baseState, isSplitView: false })).toBe(
      false,
    );
  });
});
