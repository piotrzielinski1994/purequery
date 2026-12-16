import { safeNormalize } from "@pziel/pureui";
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
    "clear-console",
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
    "close-all-tabs",
    "save-active-editor",
    "commit-transaction",
    "rollback-transaction",
  ],
  grid: [
    "toggle-record-view",
    "delete-rows",
    "toggle-json-view",
    "toggle-structure-view",
    "open-find",
    "refresh-table",
    "add-row",
    "clone-rows",
    "undelete-rows",
    "edit-document",
    "copy-rows-csv",
    "copy-rows-json",
    "copy-rows-sql",
    "export-rows-csv",
    "export-rows-json",
    "load-more-rows",
    "save-table-changes",
    "discard-table-changes",
    "generate-mock-data",
  ],
  tree: [
    "delete-nodes",
    "rename-node",
    "toggle-connection",
    "backup-database",
    "edit-folder-env",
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
  editor: [
    "run-query",
    "save-script",
    "cancel-query",
    "new-script",
    "delete-script",
  ],
};

const EXPECTED_IDS: ShortcutActionId[] = (
  Object.keys(EXPECTED_BY_SCOPE) as ShortcutScope[]
).flatMap((scope) => EXPECTED_BY_SCOPE[scope]);

// The defaults of the actions added so every palette action is also rebindable.
const ADDED_DEFAULTS: Partial<Record<ShortcutActionId, string>> = {
  "clear-console": "Mod+Shift+K",
  "close-all-tabs": "Mod+Shift+W",
  "commit-transaction": "Mod+Shift+Enter",
  "rollback-transaction": "Mod+Shift+Backspace",
  "add-row": "Mod+I",
  "clone-rows": "Mod+D",
  "undelete-rows": "Mod+U",
  "edit-document": "Mod+E",
  "copy-rows-csv": "Mod+Shift+C",
  "copy-rows-json": "Mod+Shift+Y",
  "copy-rows-sql": "Mod+Shift+M",
  "export-rows-csv": "Mod+Shift+S",
  "export-rows-json": "Mod+Shift+X",
  "load-more-rows": "Mod+L",
  "save-table-changes": "Mod+S",
  "discard-table-changes": "Mod+Shift+D",
  "generate-mock-data": "Mod+G",
  "rename-node": "F2",
  "toggle-connection": "Mod+Shift+O",
  "backup-database": "Mod+Shift+B",
  "edit-folder-env": "Mod+Shift+E",
  "cancel-query": "Mod+.",
  "new-script": "Mod+T",
  "delete-script": "Mod+Alt+Backspace",
};

describe("SHORTCUT_ACTIONS registry", () => {
  // AC-001, TC-001 - behavior
  it("should define every documented action id exactly once", () => {
    const ids = SHORTCUT_ACTIONS.map((action) => action.id).sort();
    expect(ids).toEqual([...EXPECTED_IDS].sort());
  });

  it("should bind each added action to its default hotkey", () => {
    const actual = Object.fromEntries(
      SHORTCUT_ACTIONS.filter((action) => action.id in ADDED_DEFAULTS).map(
        (action) => [action.id, action.defaultHotkey],
      ),
    );
    expect(actual).toEqual(ADDED_DEFAULTS);
  });

  it("should give every default a valid hotkey", () => {
    const invalid = SHORTCUT_ACTIONS.filter(
      (action) => safeNormalize(action.defaultHotkey) === null,
    ).map((action) => action.id);
    expect(invalid).toEqual([]);
  });

  it("should not repeat a default hotkey within one scope", () => {
    const seen = new Map<string, ShortcutActionId>();
    const duplicates = SHORTCUT_ACTIONS.flatMap((action) => {
      const key = `${action.scope}:${safeNormalize(action.defaultHotkey)}`;
      const first = seen.get(key);
      seen.set(key, action.id);
      return first ? [`${first} / ${action.id}`] : [];
    });
    expect(duplicates).toEqual([]);
  });
});
