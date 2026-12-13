import { describe, expect, it } from "vitest";

import {
  SHORTCUT_ACTIONS,
  type ShortcutActionId,
  type ShortcutScope,
} from "@/lib/shortcuts/registry";

// The full set of action ids the spec lists, grouped by their documented scope.
const EXPECTED_BY_SCOPE: Record<ShortcutScope, ShortcutActionId[]> = {
  global: [
    "open-command-palette",
    "open-quick-open",
    "open-workspace",
    "open-settings",
    "new-database",
    "new-folder",
    "toggle-sidebar",
    "toggle-console",
    "collapse-all-folders",
    "expand-all-folders",
    "collapse-folder",
    "expand-folder",
    "toggle-theme",
    "toggle-fullscreen",
    "toggle-split-orientation",
    "nav-back",
    "nav-forward",
    "panel-expand",
    "panel-shrink",
    "split-pane-right",
    "split-pane-down",
    "focus-pane-left",
    "focus-pane-right",
    "focus-pane-up",
    "focus-pane-down",
    "close-pane",
  ],
  tab: [
    "next-tab",
    "prev-tab",
    "close-tab",
    "close-other-tabs",
    "save-active-editor",
  ],
  grid: [
    "toggle-record-view",
    "delete-rows",
    "toggle-json-view",
    "toggle-structure-view",
    "open-find",
    "refresh-table",
  ],
  tree: [
    "delete-nodes",
    "tree-nav-up",
    "tree-nav-down",
    "tree-nav-first",
    "tree-nav-last",
    "tree-expand",
    "tree-collapse",
    "tree-activate",
    "tree-extend-up",
    "tree-extend-down",
    "tree-move-up",
    "tree-move-down",
    "tree-outdent",
    "tree-nest",
    "open-context-menu",
  ],
  editor: ["run-query", "save-script"],
};

const EXPECTED_IDS: ShortcutActionId[] = (
  Object.keys(EXPECTED_BY_SCOPE) as ShortcutScope[]
).flatMap((scope) => EXPECTED_BY_SCOPE[scope]);

describe("SHORTCUT_ACTIONS registry", () => {
  // AC-001, TC-001 - behavior
  it("should define every documented action id exactly once", () => {
    const ids = SHORTCUT_ACTIONS.map((action) => action.id).sort();
    expect(ids).toEqual([...EXPECTED_IDS].sort());
  });
});
