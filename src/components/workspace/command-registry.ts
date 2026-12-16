export type PaletteCommandId =
  | "quick-open"
  | "open-workspace"
  | "open-settings"
  | "new-database"
  | "new-folder"
  | "close-tab"
  | "close-other-tabs"
  | "close-all-tabs"
  | "next-tab"
  | "prev-tab"
  | "nav-back"
  | "nav-forward"
  | "new-tab"
  | "generate-mock-data"
  | "toggle-split-orientation"
  | "toggle-sidebar"
  | "toggle-console"
  | "collapse-all-folders"
  | "expand-all-folders"
  | "collapse-folder"
  | "expand-folder"
  | "toggle-theme"
  | "toggle-fullscreen"
  | "toggle-json-view"
  | "toggle-structure-view"
  | "open-find"
  | "panel-expand"
  | "panel-shrink"
  | "save-active-editor"
  | "rename-node"
  | "toggle-connection"
  | "backup-database"
  | "edit-folder-env"
  | "delete-nodes"
  | "run-query"
  | "cancel-query"
  | "save-script"
  | "new-script"
  | "delete-script"
  | "commit-transaction"
  | "rollback-transaction"
  | "refresh-table"
  | "add-row"
  | "load-more-rows"
  | "save-table-changes"
  | "discard-table-changes"
  | "clone-rows"
  | "undelete-rows"
  | "edit-document"
  | "delete-rows"
  | "copy-rows-csv"
  | "copy-rows-json"
  | "copy-rows-sql"
  | "export-rows-csv"
  | "export-rows-json"
  | "toggle-record-view"
  | "clear-console"
  | PaneActionId;

export type PaletteState = {
  openTabCount: number;
  isSplitView: boolean;
  isTableActive: boolean;
  hasTreeSelection: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  paneCount: number;
  // The kind of the node a single-target tree action applies to (see actionTargetId).
  nodeTargetKind: "folder" | "database" | null;
  isManualCommit: boolean;
};

import { PANE_SHORTCUT_ACTIONS, type PaneActionId } from "@pziel/pureui";
import type { ShortcutActionId } from "@/lib/shortcuts/registry";

// Palette command groups, in the order they render under their headings. Keeps the palette scannable
// (Create / Tabs / Panes / Tree / Query / Table / View) instead of one flat mishmash.
export type PaletteGroup =
  | "Create"
  | "Tabs"
  | "Panes"
  | "Tree"
  | "Query"
  | "Table"
  | "View";

export const PALETTE_GROUP_ORDER: readonly PaletteGroup[] = [
  "Create",
  "Tabs",
  "Panes",
  "Tree",
  "Query",
  "Table",
  "View",
];

export type PaletteCommandDef = {
  id: PaletteCommandId;
  name: string;
  group: PaletteGroup;
  // The registry action whose effective binding supplies the displayed hint;
  // commands with no bound shortcut (e.g. new-tab) omit it.
  actionId?: ShortcutActionId;
  when: (state: PaletteState) => boolean;
};

const hasTabs = (state: PaletteState) => state.openTabCount >= 1;
const hasMultipleTabs = (state: PaletteState) => state.openTabCount >= 2;
const hasMultiplePanes = (state: PaletteState) => state.paneCount >= 2;
const isTable = (state: PaletteState) => state.isTableActive;
const hasRows = (state: PaletteState) =>
  state.isTableActive || state.isSplitView;

export const PALETTE_COMMANDS: readonly PaletteCommandDef[] = [
  {
    id: "quick-open",
    name: "Quick open table",
    group: "View",
    actionId: "open-quick-open",
    when: () => true,
  },
  {
    id: "open-workspace",
    name: "Open workspace folder",
    group: "View",
    actionId: "open-workspace",
    when: () => true,
  },
  {
    id: "open-settings",
    name: "Open settings",
    group: "View",
    actionId: "open-settings",
    when: () => true,
  },
  {
    id: "new-database",
    name: "New database",
    group: "Create",
    actionId: "new-database",
    when: () => true,
  },
  {
    id: "new-folder",
    name: "New folder",
    group: "Create",
    actionId: "new-folder",
    when: () => true,
  },
  { id: "new-tab", name: "New tab", group: "Create", when: () => true },
  {
    id: "generate-mock-data",
    name: "Generate mock data",
    group: "Create",
    actionId: "generate-mock-data",
    when: (state) => state.isTableActive,
  },
  {
    id: "next-tab",
    name: "Next tab",
    group: "Tabs",
    actionId: "next-tab",
    when: hasMultipleTabs,
  },
  {
    id: "prev-tab",
    name: "Previous tab",
    group: "Tabs",
    actionId: "prev-tab",
    when: hasMultipleTabs,
  },
  {
    id: "nav-back",
    name: "Navigate back",
    group: "Tabs",
    actionId: "nav-back",
    when: (state) => state.canGoBack,
  },
  {
    id: "nav-forward",
    name: "Navigate forward",
    group: "Tabs",
    actionId: "nav-forward",
    when: (state) => state.canGoForward,
  },
  {
    id: "close-tab",
    name: "Close tab",
    group: "Tabs",
    actionId: "close-tab",
    when: hasTabs,
  },
  {
    id: "close-other-tabs",
    name: "Close other tabs",
    group: "Tabs",
    actionId: "close-other-tabs",
    when: hasMultipleTabs,
  },
  {
    id: "close-all-tabs",
    name: "Close all tabs",
    group: "Tabs",
    actionId: "close-all-tabs",
    when: hasTabs,
  },
  {
    id: "save-active-editor",
    name: "Save editor",
    group: "Tabs",
    actionId: "save-active-editor",
    when: hasTabs,
  },
  ...PANE_SHORTCUT_ACTIONS.map(
    (action): PaletteCommandDef => ({
      id: action.id,
      name: action.name,
      group: "Panes",
      actionId: action.id,
      when: action.id.startsWith("split-") ? () => true : hasMultiplePanes,
    }),
  ),
  {
    id: "rename-node",
    name: "Rename selected",
    group: "Tree",
    actionId: "rename-node",
    when: (state) => state.nodeTargetKind !== null,
  },
  {
    id: "toggle-connection",
    name: "Connect / disconnect database",
    group: "Tree",
    actionId: "toggle-connection",
    when: (state) => state.nodeTargetKind === "database",
  },
  {
    id: "backup-database",
    name: "Backup database",
    group: "Tree",
    actionId: "backup-database",
    when: (state) => state.nodeTargetKind === "database",
  },
  {
    id: "edit-folder-env",
    name: "Edit folder .env",
    group: "Tree",
    actionId: "edit-folder-env",
    when: (state) => state.nodeTargetKind === "folder",
  },
  {
    id: "delete-nodes",
    name: "Delete selected",
    group: "Tree",
    actionId: "delete-nodes",
    when: (state) => state.hasTreeSelection,
  },
  {
    id: "run-query",
    name: "Run query",
    group: "Query",
    actionId: "run-query",
    when: (state) => state.isSplitView,
  },
  {
    id: "cancel-query",
    name: "Cancel query",
    group: "Query",
    actionId: "cancel-query",
    when: (state) => state.isSplitView,
  },
  {
    id: "save-script",
    name: "Save script",
    group: "Query",
    actionId: "save-script",
    when: (state) => state.isSplitView,
  },
  {
    id: "new-script",
    name: "New script",
    group: "Query",
    actionId: "new-script",
    when: (state) => state.isSplitView,
  },
  {
    id: "delete-script",
    name: "Delete script",
    group: "Query",
    actionId: "delete-script",
    when: (state) => state.isSplitView,
  },
  {
    id: "commit-transaction",
    name: "Commit transaction",
    group: "Query",
    actionId: "commit-transaction",
    when: (state) => state.isManualCommit,
  },
  {
    id: "rollback-transaction",
    name: "Rollback transaction",
    group: "Query",
    actionId: "rollback-transaction",
    when: (state) => state.isManualCommit,
  },
  {
    id: "refresh-table",
    name: "Refresh table",
    group: "Table",
    actionId: "refresh-table",
    when: isTable,
  },
  {
    id: "add-row",
    name: "Add row",
    group: "Table",
    actionId: "add-row",
    when: isTable,
  },
  {
    id: "load-more-rows",
    name: "Load more rows",
    group: "Table",
    actionId: "load-more-rows",
    when: isTable,
  },
  {
    id: "save-table-changes",
    name: "Save table changes",
    group: "Table",
    actionId: "save-table-changes",
    when: isTable,
  },
  {
    id: "discard-table-changes",
    name: "Discard table changes",
    group: "Table",
    actionId: "discard-table-changes",
    when: isTable,
  },
  {
    id: "clone-rows",
    name: "Clone selected rows",
    group: "Table",
    actionId: "clone-rows",
    when: isTable,
  },
  {
    id: "undelete-rows",
    name: "Undo delete of selected rows",
    group: "Table",
    actionId: "undelete-rows",
    when: isTable,
  },
  {
    id: "edit-document",
    name: "Edit selected document",
    group: "Table",
    actionId: "edit-document",
    when: isTable,
  },
  {
    id: "delete-rows",
    name: "Delete selected rows",
    group: "Table",
    actionId: "delete-rows",
    when: isTable,
  },
  {
    id: "copy-rows-csv",
    name: "Copy selected rows as CSV",
    group: "Table",
    actionId: "copy-rows-csv",
    when: hasRows,
  },
  {
    id: "copy-rows-json",
    name: "Copy selected rows as JSON",
    group: "Table",
    actionId: "copy-rows-json",
    when: hasRows,
  },
  {
    id: "copy-rows-sql",
    name: "Copy selected rows as SQL",
    group: "Table",
    actionId: "copy-rows-sql",
    when: isTable,
  },
  {
    id: "export-rows-csv",
    name: "Export selected rows as CSV",
    group: "Table",
    actionId: "export-rows-csv",
    when: hasRows,
  },
  {
    id: "export-rows-json",
    name: "Export selected rows as JSON",
    group: "Table",
    actionId: "export-rows-json",
    when: hasRows,
  },
  {
    id: "toggle-sidebar",
    name: "Toggle sidebar",
    group: "View",
    actionId: "toggle-sidebar",
    when: () => true,
  },
  {
    id: "toggle-console",
    name: "Toggle console panel",
    group: "View",
    actionId: "toggle-console",
    when: () => true,
  },
  {
    id: "collapse-all-folders",
    name: "Collapse all",
    group: "View",
    actionId: "collapse-all-folders",
    when: () => true,
  },
  {
    id: "expand-all-folders",
    name: "Expand all folders",
    group: "View",
    actionId: "expand-all-folders",
    when: () => true,
  },
  {
    id: "collapse-folder",
    name: "Collapse selected",
    group: "View",
    actionId: "collapse-folder",
    when: (state) => state.hasTreeSelection,
  },
  {
    id: "expand-folder",
    name: "Expand selected",
    group: "View",
    actionId: "expand-folder",
    when: (state) => state.hasTreeSelection,
  },
  {
    id: "toggle-split-orientation",
    name: "Toggle split layout (rows / columns)",
    group: "View",
    actionId: "toggle-split-orientation",
    when: (state) => state.isSplitView,
  },
  {
    id: "toggle-theme",
    name: "Toggle theme",
    group: "View",
    actionId: "toggle-theme",
    when: () => true,
  },
  {
    id: "toggle-fullscreen",
    name: "Toggle fullscreen",
    group: "View",
    actionId: "toggle-fullscreen",
    when: () => true,
  },
  {
    id: "toggle-json-view",
    name: "View rows as JSON",
    group: "View",
    actionId: "toggle-json-view",
    when: (state) => state.isTableActive,
  },
  {
    id: "toggle-record-view",
    name: "Toggle record view",
    group: "View",
    actionId: "toggle-record-view",
    when: hasRows,
  },
  {
    id: "toggle-structure-view",
    name: "View table structure",
    group: "View",
    actionId: "toggle-structure-view",
    when: (state) => state.isTableActive,
  },
  {
    id: "open-find",
    name: "Find",
    group: "View",
    actionId: "open-find",
    when: () => true,
  },
  {
    id: "clear-console",
    name: "Clear console tab",
    group: "View",
    actionId: "clear-console",
    when: () => true,
  },
  {
    id: "panel-expand",
    name: "Expand panel",
    group: "View",
    actionId: "panel-expand",
    when: () => true,
  },
  {
    id: "panel-shrink",
    name: "Shrink panel",
    group: "View",
    actionId: "panel-shrink",
    when: () => true,
  },
];
