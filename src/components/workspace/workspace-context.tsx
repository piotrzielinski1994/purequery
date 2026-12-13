import {
  closePaneAllTabs as closeAllPaneTabs,
  closePaneOtherTabs as closeOtherPaneTabs,
  closePaneTab,
  focusedPane,
  focusPane as focusPaneIn,
  openPaneTab as openTab,
  type PaneDirection,
  paneCount,
  paneInDirection,
  removePane,
  removeTabEverywhere,
  setSplitRatio,
  singlePane,
  splitPane as splitPaneIn,
} from "@pziel/pureui";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { GroupImperativeHandle } from "react-resizable-panels";
import { toast } from "sonner";
import { log, logError } from "@/lib/logging/log";
import { createNoopLogStream, type LogStream } from "@/lib/logging/log-stream";
import { setLogRedactions } from "@/lib/logging/redact";
import type {
  PanelGroupKey,
  PanelLayout,
  Settings,
} from "@/lib/settings/settings";
import { useSettingsOptional } from "@/lib/settings/settings-context";
import {
  type EnvMap,
  type EnvTarget,
  effectiveEnv,
  envValues,
  parseDotenv,
  serializeDotenv,
  setDotenvValue,
} from "@/lib/workspace/dotenv";
import type { WriteResult } from "@/lib/workspace/fs";
import { type LogLine, parseLogLine } from "@/lib/workspace/log-line";
import type {
  ConnectionConfig,
  ConnectionStatus,
  DatabaseNode,
  FolderNode,
  SavedJsScript,
  SavedScript,
  TableNode,
  TableRef,
  TableSchema,
  TreeNode,
  Variable,
  ViewObject,
} from "@/lib/workspace/model";
import { folderIds, SETTINGS_TAB_ID } from "@/lib/workspace/model";
import {
  type MoveTarget,
  moveNode as moveTreeNode,
  moveNodes as moveTreeNodes,
} from "@/lib/workspace/move";
import {
  canGoBack,
  canGoForward,
  currentEntry,
  EMPTY_NAV,
  goBack as goBackNav,
  goForward as goForwardNav,
  type NavState,
  pushNavigation,
} from "@/lib/workspace/nav-history";
import {
  DEFAULT_PANE_STATE,
  type PanesState,
  setDatabaseTab as setPaneDatabaseTab,
} from "@/lib/workspace/pane-state";
import { insertNode } from "@/lib/workspace/tree-edit";
import { flattenSelectable, rangeBetween } from "@/lib/workspace/tree-select";

// How a click adjusts the sidebar multi-selection: a plain click replaces it, a
// Cmd/Ctrl click toggles one row, a Shift click selects the range from the
// anchor to the clicked row over the visible (expanded) rows.
export type SelectMode = "replace" | "toggle" | "range";

export type DatabaseTab =
  | "sql"
  | "views"
  | "procedures"
  | "functions"
  | "triggers"
  | "sequences"
  | "script"
  | "settings"
  | "query"
  | "variables";

export type SplitOrientation = "horizontal" | "vertical";

// The .env editor that owns Cmd+S and the close-confirm: the root .env in Settings or one folder's
// Env tab. Only the focused pane's editor registers.
export type EditorScope =
  | { kind: "env" }
  | { kind: "theme" }
  | { kind: "folder"; id: string };

export type ActiveEditor = {
  scope: EditorScope;
  isDirty: boolean;
  canSave: boolean;
  save: () => void;
};

export type CloseKind = "one" | "others" | "all";

export type PendingClose = {
  kind: CloseKind;
  tabId: string;
  dirtyCount: number;
  close: () => void;
} | null;

type MutationBase = {
  id: string;
  tableId: string;
  tableName: string;
  sql: string;
};

export type CellMutation = MutationBase & {
  kind: "cell";
  column: string;
  rowIndex: number;
  pkValue: string | null;
  oldValue: string | null;
  newValue: string;
};

export type InsertMutation = MutationBase & {
  kind: "insert";
  draftId: string;
  values: Record<string, string | null>;
};

export type DeleteMutation = MutationBase & {
  kind: "delete";
  pkColumn: string;
  pkValue: string;
};

// MongoDB full-document replace: the edited document JSON, matched on its pk (_id). Staged like the
// other mutations and applied via replaceOne on Save.
export type ReplaceMutation = MutationBase & {
  kind: "replace";
  pkValue: string;
  document: string;
};

export type PendingMutation =
  | CellMutation
  | InsertMutation
  | DeleteMutation
  | ReplaceMutation;

export type HistoryEntry = {
  id: string;
  sql: string;
  status: "success" | "error";
  message: string;
  at: string;
};

type OpenNode = DatabaseNode | TableNode | FolderNode;

type WorkspaceContextValue = {
  tree: TreeNode[];
  consoleLines: string[];
  expandedIds: Set<string>;
  openTabIds: string[];
  activeTabId: string | null;
  activeDatabaseTab: DatabaseTab;
  nodesById: Map<string, OpenNode>;
  databaseIdByTableId: Map<string, string>;
  activeNode: OpenNode | null;
  connectionStatus: Map<string, ConnectionStatus>;
  connections: Map<string, ConnectionConfig>;
  databaseSchemas: Map<string, TableSchema[]>;
  pendingEdits: PendingMutation[];
  history: HistoryEntry[];
  splitOrientation: SplitOrientation;
  toggleSplitOrientation: () => void;
  // Content panes (tmux-like splits). The tab fields above (openTabIds/activeTabId/activeNode/
  // activeDatabaseTab) and the tab actions read/act on the FOCUSED pane; PaneScope re-provides them
  // for one pane's subtree. updatePanes is the raw functional setter PaneScope builds on.
  panes: PanesState;
  updatePanes: (update: (state: PanesState) => PanesState) => void;
  focusPane: (paneId: string) => void;
  // Splits the focused pane (horizontal = new pane on the right, vertical = below); returns the new
  // pane id.
  splitPane: (orientation: SplitOrientation) => string;
  // Closes the focused pane with its tabs; returns the pane that takes the focus.
  closePane: () => string | null;
  // Focuses the neighbour pane in a direction; returns its id, or null when there is none.
  focusPaneInDirection: (direction: PaneDirection) => string | null;
  setPaneSplitRatio: (splitId: string, ratio: number) => void;
  layouts: Settings["layouts"];
  saveLayout: (group: PanelGroupKey, layout: PanelLayout) => void;
  registerPanelGroup: (
    key: PanelGroupKey,
    handle: GroupImperativeHandle | null,
  ) => void;
  getPanelGroup: (key: PanelGroupKey) => GroupImperativeHandle | null;
  toggleExpand: (id: string) => void;
  collapseAll: () => void;
  expandAllFolders: () => void;
  collapseSelected: () => void;
  expandSelected: () => void;
  openNode: (id: string) => void;
  openSettings: () => void;
  setActiveTab: (id: string) => void;
  closeTab: (id: string) => void;
  closeOtherTabs: (keepId: string) => void;
  closeAllTabs: () => void;
  setDatabaseTab: (tab: DatabaseTab) => void;
  newTab: () => void;
  // Create a database (optionally inside a folder) and open its settings tab. No parentId = root.
  addDatabase: (parentId?: string) => void;
  addFolder: (name: string) => void;
  // Create a new folder (optionally inside a folder) and begin renaming it inline. No parentId = root.
  createFolder: (parentId?: string) => void;
  moveNode: (dragId: string, target: MoveTarget) => void;
  moveNodes: (dragIds: string[], target: MoveTarget) => void;
  // Inline rename of any tree node (folder or database). Empty/blank name is ignored.
  renameNode: (id: string, name: string) => void;
  // Which node is being renamed inline in the sidebar (null = none), plus its controls.
  renamingNodeId: string | null;
  beginRename: (id: string) => void;
  cancelRename: () => void;
  // Sidebar multi-selection of folders/databases (tables are never selectable). A plain click
  // replaces it, Cmd/Ctrl toggles, Shift ranges from the anchor over the visible rows.
  selectedIds: Set<string>;
  selectInTree: (id: string, mode: SelectMode) => void;
  clearSelection: () => void;
  renameDatabase: (id: string, name: string) => void;
  setDatabaseAccent: (id: string, color: string | null) => void;
  setDatabaseReadOnly: (id: string, readOnly: boolean) => void;
  setDatabaseDefaultSchema: (id: string, defaultSchema: string | null) => void;
  setDatabaseManualCommit: (id: string, manualCommit: boolean) => void;
  setDatabaseVariables: (id: string, variables: Variable[]) => void;
  rootEnvText: string | null;
  isRootEnvReadable: boolean;
  saveRootEnv: (text: string) => Promise<boolean>;
  envFor: (nodeId: string) => EnvMap;
  setTokenValue: (target: EnvTarget, value: string) => void;
  revealTokenSource: (target: EnvTarget) => void;
  setFolderEnv: (folderId: string, rows: Variable[]) => void;
  registerActiveEditor: (editor: ActiveEditor | null) => void;
  // The tab of the registered editor while it holds unsaved edits (drives the tab dot).
  dirtyTabIds: ReadonlySet<string>;
  // The Cmd+S entry point: saves the dirty active editor, toasts "Saved" for a clean one.
  saveActive: () => void;
  // Runs close() at once, or holds it behind the unsaved-changes confirm when one of tabIds is dirty.
  requestClose: (tabIds: string[], close: () => void, kind?: CloseKind) => void;
  pendingClose: PendingClose;
  popupCanSave: boolean;
  confirmPendingClose: () => void;
  savePendingClose: () => void;
  cancelPendingClose: () => void;
  saveScript: (databaseId: string, name: string, sql: string) => boolean;
  // Overwrite the sql of an EXISTING saved script (matched by name). Used when Cmd/Ctrl+S is pressed
  // while a named script is the active document - it saves in place, no name prompt.
  updateScript: (databaseId: string, name: string, sql: string) => void;
  // Rename a saved script in place (first save of an `untitled`). Returns false if the new name
  // already exists on that database (caller keeps the dialog/old name).
  renameScript: (
    databaseId: string,
    oldName: string,
    newName: string,
  ) => boolean;
  deleteScript: (databaseId: string, name: string) => void;
  // Which saved script is the active document per database (the tab the editor is editing). In
  // memory only - resets to the first script on reload.
  activeScriptByDb: Map<string, string>;
  setActiveScript: (databaseId: string, name: string) => void;
  // Per-script unsaved editor draft, keyed by `${databaseId}::${scriptName}`, kept in the provider
  // so edits survive the SQL pane unmounting on a content-tab/script switch. In-memory only - the
  // saved sql is what persists to workspace.json (on Cmd/Ctrl+S).
  sqlBuffers: Map<string, string>;
  setSqlBuffer: (key: string, sql: string) => void;
  clearSqlBuffer: (key: string) => void;
  // Per-table APPLIED filter, keyed by tableId, kept in the provider so the filter survives the
  // table card unmounting on a content-tab switch (the card is a singleton keyed on the active node,
  // so its own state would otherwise reset). In-memory only - filters are ephemeral, not persisted.
  tableFilters: Map<string, string>;
  setTableFilter: (tableId: string, filter: string) => void;
  // F12 manual-commit: the write statements in each database's open transaction, keyed by db id, in
  // execution order (the Commit modal lists them). Appended per write, cleared on commit/rollback.
  txStatements: Map<string, string[]>;
  appendTxStatement: (databaseId: string, sql: string) => void;
  clearTxStatements: (databaseId: string) => void;
  // FK-navigation back/forward history: `navigateTo` records a jump (opens the target tab + applies
  // the filter, pushing a history entry from the current position); `goBack`/`goForward` walk the
  // (tableId, filter) stack, restoring both the active tab and that table's filter. In-memory only.
  navigateTo: (target: { tableId: string; filter: string }) => void;
  goBack: () => void;
  goForward: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  // JS saved-script document tabs (F7), mirroring the SQL saveScript/... family but keyed on `code`.
  saveJsScript: (databaseId: string, name: string, code: string) => boolean;
  updateJsScript: (databaseId: string, name: string, code: string) => void;
  renameJsScript: (
    databaseId: string,
    oldName: string,
    newName: string,
  ) => boolean;
  deleteJsScript: (databaseId: string, name: string) => void;
  activeJsScriptByDb: Map<string, string>;
  setActiveJsScript: (databaseId: string, name: string) => void;
  jsBuffers: Map<string, string>;
  setJsBuffer: (key: string, code: string) => void;
  clearJsBuffer: (key: string) => void;
  // Append a line to the bottom Console log / clear it (F7 script output). The log appends across
  // runs and is only wiped by the Console Clear button.
  appendConsoleLine: (line: string) => void;
  clearConsole: () => void;
  accentColorFor: (id: string) => string | null;
  removeNode: (id: string) => void;
  removeNodes: (ids: string[]) => void;
  setConnectionStatus: (id: string, status: ConnectionStatus) => void;
  setConnection: (id: string, config: ConnectionConfig) => void;
  removeConnection: (id: string) => void;
  setDatabaseSchema: (id: string, schema: TableSchema[]) => void;
  updateDatabaseConfig: (id: string, config: ConnectionConfig) => void;
  setDatabaseTables: (id: string, tables: TableRef[]) => void;
  setDatabaseViews: (id: string, views: ViewObject[]) => void;
  upsertPendingEdit: (edit: PendingMutation) => void;
  discardPendingEdit: (id: string) => void;
  discardPendingEditsForTable: (tableId: string) => void;
  discardAllPendingEdits: () => void;
  addHistoryEntry: (entry: HistoryEntry) => void;
  clearHistory: () => void;
  // Called when the user wants to open a workspace folder (empty state button or palette command).
  onOpenWorkspace?: () => void;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

// Chrome visibility (sidebar/console) lives in its OWN small context, split out of the big
// workspace value on purpose: toggling it must NOT rebuild the workspace value (which every
// content consumer - the heavy 200-row TableCard among them - subscribes to). A toggle rebuilds
// only this tiny value, so the table subtree never re-renders on Cmd+B / Cmd+J.
// Which panel should grab keyboard focus after a toggle: the just-shown panel, or
// "content" when a panel was hidden (so focus never sticks on an unmounted panel).
// A consume-once flag (not a nonce) - a freshly-mounted panel consumer focuses then
// clears it.
export type PanelFocusTarget = "sidebar" | "console" | "content" | null;

type ChromeContextValue = {
  isSidebarVisible: boolean;
  toggleSidebar: () => void;
  isConsoleVisible: boolean;
  toggleConsole: () => void;
  pendingPanelFocus: PanelFocusTarget;
  requestPanelFocus: (target: PanelFocusTarget) => void;
  consumePanelFocus: () => void;
};

const ChromeContext = createContext<ChromeContextValue | null>(null);

// The JSON-view toggle is likewise isolated: only TableView reads it, and only it flips on Mod+
// Shift+J, so keeping it out of the workspace value means neither a chrome toggle nor a JSON toggle
// churns the other's subtree.
type JsonViewContextValue = {
  isJsonView: boolean;
  toggleJsonView: () => void;
};

const JsonViewContext = createContext<JsonViewContextValue | null>(null);

// The Structure-view toggle (F6 #14) is isolated exactly like the JSON view: only TableView reads
// it and only it flips on the toggle, so keeping it out of the workspace value means neither a
// chrome toggle nor a view toggle churns the heavy TableCard subtree.
type StructureViewContextValue = {
  isStructureView: boolean;
  toggleStructureView: () => void;
};

const StructureViewContext = createContext<StructureViewContextValue | null>(
  null,
);

// The mock-data dialog's open flag (F17), isolated exactly like the JSON / Structure view toggles:
// only LiveTable reads it and only the palette command flips it on, so keeping it out of the
// workspace value means opening the dialog never churns the heavy TableCard subtree.
type MockDataContextValue = {
  isMockDataOpen: boolean;
  openMockData: () => void;
  closeMockData: () => void;
};

const MockDataContext = createContext<MockDataContextValue | null>(null);

// The table quick-open (`Mod+P`) overlay's open flag. Isolated like MockData: opening it must not
// rebuild the workspace value (which the heavy TableCard reads) - only this tiny value + the
// overlay. The searchable entries are derived from `tree` at the call site, not stored here.
type QuickOpenContextValue = {
  isQuickOpenOpen: boolean;
  openQuickOpen: () => void;
  closeQuickOpen: () => void;
};

const QuickOpenContext = createContext<QuickOpenContextValue | null>(null);

// Per-pane JSON / Structure view toggles. The top-level JsonView/StructureView contexts expose the
// focused pane's pair (palette + global readers); PaneScope re-provides its own pane's pair.
type PaneViewsContextValue = {
  jsonView: (paneId: string) => JsonViewContextValue;
  structureView: (paneId: string) => StructureViewContextValue;
};

const PaneViewsContext = createContext<PaneViewsContextValue | null>(null);

// The application file-log stream (F18). Lines are pushed from tauri-plugin-log's Webview target
// and can arrive on every query/mutation, so - like the chrome/view toggles above - this lives in
// its OWN context: an append must NOT rebuild the workspace value (which the heavy TableCard reads),
// only this tiny value + the Console subtree.
type LogLinesContextValue = {
  logLines: LogLine[];
  appendLogLine: (raw: string, level?: number) => void;
  clearLogLines: () => void;
};

const LogLinesContext = createContext<LogLinesContextValue | null>(null);

function indexNodes(nodes: TreeNode[]): Map<string, OpenNode> {
  const flatten = (node: TreeNode): OpenNode[] => {
    if (node.kind === "folder") {
      return [node, ...node.children.flatMap(flatten)];
    }
    if (node.kind === "database") {
      return [node, ...node.tables];
    }
    return [node];
  };
  return new Map(nodes.flatMap(flatten).map((node) => [node.id, node]));
}

function indexTableParents(nodes: TreeNode[]): Map<string, string> {
  const walk = (node: TreeNode): [string, string][] => {
    if (node.kind === "folder") {
      return node.children.flatMap(walk);
    }
    if (node.kind === "database") {
      return node.tables.map((table) => [table.id, node.id]);
    }
    return [];
  };
  return new Map(nodes.flatMap(walk));
}

function tablesFromRefs(databaseId: string, refs: TableRef[]): TableNode[] {
  return refs.map(({ schema, name }) => ({
    kind: "table",
    // The schema is part of the id so two tables that share a name across schemas
    // (public.users / analytics.users) are distinct tree nodes and tab keys.
    id: `${databaseId}::${schema ?? ""}::${name}`,
    name,
    schema,
    columns: [],
    rows: [],
  }));
}

function replaceDatabaseTables(
  nodes: TreeNode[],
  databaseId: string,
  tables: TableNode[],
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: replaceDatabaseTables(node.children, databaseId, tables),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return { ...node, tables };
    }
    return node;
  });
}

function replaceDatabaseViews(
  nodes: TreeNode[],
  databaseId: string,
  views: ViewObject[],
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: replaceDatabaseViews(node.children, databaseId, views),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return { ...node, views };
    }
    return node;
  });
}

function applyDatabaseConfig(
  nodes: TreeNode[],
  databaseId: string,
  config: ConnectionConfig,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: applyDatabaseConfig(node.children, databaseId, config),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      const {
        kind,
        id,
        name,
        accentColor,
        readOnly,
        manualCommit,
        defaultSchema,
        tables,
        views,
        sql,
        savedScripts,
        savedJsScripts,
        variables,
        result,
      } = node;
      return {
        kind,
        id,
        name,
        accentColor,
        readOnly,
        manualCommit,
        defaultSchema,
        tables,
        views,
        sql,
        savedScripts,
        savedJsScripts,
        variables,
        result,
        ...config,
      };
    }
    return node;
  });
}

function newDatabaseNode(id: string): DatabaseNode {
  return {
    kind: "database",
    id,
    name: "new_database",
    accentColor: null,
    readOnly: false,
    manualCommit: false,
    defaultSchema: null,
    engine: "postgres",
    host: "localhost",
    port: 5432,
    database: "",
    user: "",
    password: "",
    tables: [],
    views: [],
    sql: "",
    savedScripts: [],
    savedJsScripts: [],
    variables: [],
    result: {
      status: "success",
      timeMs: 0,
      rowCount: 0,
      columns: [],
      rows: [],
      message: "",
    },
  };
}

function newFolderNode(id: string, name: string): FolderNode {
  return { kind: "folder", id, name, children: [] };
}

function databaseIdsIn(node: TreeNode): string[] {
  if (node.kind === "folder") {
    return node.children.flatMap(databaseIdsIn);
  }
  if (node.kind === "database") {
    return [node.id];
  }
  return [];
}

function findNode(nodes: TreeNode[], targetId: string): TreeNode | null {
  for (const node of nodes) {
    if (node.id === targetId) {
      return node;
    }
    if (node.kind === "folder") {
      const found = findNode(node.children, targetId);
      if (found) {
        return found;
      }
    }
  }
  return null;
}

function removeNodeFromTree(nodes: TreeNode[], targetId: string): TreeNode[] {
  return nodes
    .filter((node) => node.id !== targetId)
    .map((node) =>
      node.kind === "folder"
        ? { ...node, children: removeNodeFromTree(node.children, targetId) }
        : node,
    );
}

// Rename ANY node (folder or database) by id. Folders recurse into their children so a nested
// target is still found.
function renameNodeInTree(
  nodes: TreeNode[],
  targetId: string,
  name: string,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.id === targetId && node.kind !== "table") {
      return { ...node, name };
    }
    if (node.kind === "folder") {
      return {
        ...node,
        children: renameNodeInTree(node.children, targetId, name),
      };
    }
    return node;
  });
}

function setAccentColor(
  nodes: TreeNode[],
  databaseId: string,
  accentColor: string | null,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: setAccentColor(node.children, databaseId, accentColor),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return { ...node, accentColor };
    }
    return node;
  });
}

function setReadOnly(
  nodes: TreeNode[],
  databaseId: string,
  readOnly: boolean,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: setReadOnly(node.children, databaseId, readOnly),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return { ...node, readOnly };
    }
    return node;
  });
}

function setManualCommit(
  nodes: TreeNode[],
  databaseId: string,
  manualCommit: boolean,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: setManualCommit(node.children, databaseId, manualCommit),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return { ...node, manualCommit };
    }
    return node;
  });
}

function setDefaultSchema(
  nodes: TreeNode[],
  databaseId: string,
  defaultSchema: string | null,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: setDefaultSchema(node.children, databaseId, defaultSchema),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return { ...node, defaultSchema };
    }
    return node;
  });
}

function setFolderDotenv(
  nodes: TreeNode[],
  folderId: string,
  dotenv: string,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind !== "folder") {
      return node;
    }
    if (node.id !== folderId) {
      return {
        ...node,
        children: setFolderDotenv(node.children, folderId, dotenv),
      };
    }
    const { dotenv: _previous, strayDotenv: _stray, ...rest } = node;
    return dotenv === "" ? rest : { ...rest, dotenv };
  });
}

function setVariables(
  nodes: TreeNode[],
  databaseId: string,
  variables: Variable[],
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: setVariables(node.children, databaseId, variables),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return { ...node, variables };
    }
    return node;
  });
}

function addSavedScript(
  nodes: TreeNode[],
  databaseId: string,
  script: SavedScript,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: addSavedScript(node.children, databaseId, script),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return { ...node, savedScripts: [...node.savedScripts, script] };
    }
    return node;
  });
}

function updateSavedScript(
  nodes: TreeNode[],
  databaseId: string,
  name: string,
  sql: string,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: updateSavedScript(node.children, databaseId, name, sql),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return {
        ...node,
        savedScripts: node.savedScripts.map((script) =>
          script.name === name ? { ...script, sql } : script,
        ),
      };
    }
    return node;
  });
}

function renameSavedScript(
  nodes: TreeNode[],
  databaseId: string,
  oldName: string,
  newName: string,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: renameSavedScript(
          node.children,
          databaseId,
          oldName,
          newName,
        ),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return {
        ...node,
        savedScripts: node.savedScripts.map((script) =>
          script.name === oldName ? { ...script, name: newName } : script,
        ),
      };
    }
    return node;
  });
}

function removeSavedScript(
  nodes: TreeNode[],
  databaseId: string,
  name: string,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: removeSavedScript(node.children, databaseId, name),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return {
        ...node,
        savedScripts: node.savedScripts.filter(
          (script) => script.name !== name,
        ),
      };
    }
    return node;
  });
}

function addSavedJsScript(
  nodes: TreeNode[],
  databaseId: string,
  script: SavedJsScript,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: addSavedJsScript(node.children, databaseId, script),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return { ...node, savedJsScripts: [...node.savedJsScripts, script] };
    }
    return node;
  });
}

function updateSavedJsScript(
  nodes: TreeNode[],
  databaseId: string,
  name: string,
  code: string,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: updateSavedJsScript(node.children, databaseId, name, code),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return {
        ...node,
        savedJsScripts: node.savedJsScripts.map((script) =>
          script.name === name ? { ...script, code } : script,
        ),
      };
    }
    return node;
  });
}

function renameSavedJsScript(
  nodes: TreeNode[],
  databaseId: string,
  oldName: string,
  newName: string,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: renameSavedJsScript(
          node.children,
          databaseId,
          oldName,
          newName,
        ),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return {
        ...node,
        savedJsScripts: node.savedJsScripts.map((script) =>
          script.name === oldName ? { ...script, name: newName } : script,
        ),
      };
    }
    return node;
  });
}

function removeSavedJsScript(
  nodes: TreeNode[],
  databaseId: string,
  name: string,
): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return {
        ...node,
        children: removeSavedJsScript(node.children, databaseId, name),
      };
    }
    if (node.kind === "database" && node.id === databaseId) {
      return {
        ...node,
        savedJsScripts: node.savedJsScripts.filter(
          (script) => script.name !== name,
        ),
      };
    }
    return node;
  });
}

function toggleInSet(set: Set<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) {
    next.delete(id);
    return next;
  }
  next.add(id);
  return next;
}

type WorkspaceProviderProps = {
  children: ReactNode;
  tree?: TreeNode[];
  consoleLines?: string[];
  // The application log stream (F18). Defaults to the noop so tests/browser mount without a webview;
  // the real Tauri stream is injected by the route.
  logStream?: LogStream;
  initialExpandedIds?: string[];
  initialActiveTabId?: string;
  initialOpenTabIds?: string[];
  // Persisted pane layout; absent -> one pane holding initialOpenTabIds/initialActiveTabId.
  initialPanes?: PanesState;
  initialConnections?: [string, ConnectionConfig][];
  initialConnectionStatus?: [string, ConnectionStatus][];
  initialSidebarHidden?: boolean;
  initialConsoleHidden?: boolean;
  initialJsonView?: boolean;
  initialMockDataOpen?: boolean;
  initialQuickOpenOpen?: boolean;
  initialSplitOrientation?: SplitOrientation;
  initialLayouts?: Settings["layouts"];
  // The workspace persists only the UI-chrome slice of Settings; the theme is owned by the
  // ThemeProvider, so it is not part of this payload (the route folds it back in).
  onPersist?: (
    settings: Omit<
      Settings,
      "theme" | "shortcuts" | "windowFullscreen" | "rowLimit"
    >,
  ) => void;
  onTreeChange?: (tree: TreeNode[]) => void;
  // Called when the user wants to open a workspace folder (empty state button or palette command).
  onOpenWorkspace?: () => void;
  rootEnvText?: string;
  isRootEnvReadable?: boolean;
  onRootEnvSave?: (text: string) => Promise<WriteResult>;
};

export function WorkspaceProvider({
  children,
  tree: initialTree = [],
  consoleLines = [],
  logStream,
  initialExpandedIds = [],
  initialActiveTabId,
  initialOpenTabIds,
  initialPanes,
  initialConnections = [],
  initialConnectionStatus = [],
  initialSidebarHidden = false,
  initialConsoleHidden = false,
  initialJsonView = false,
  initialMockDataOpen = false,
  initialQuickOpenOpen = false,
  initialSplitOrientation = "horizontal",
  initialLayouts = {},
  onPersist,
  onTreeChange,
  onOpenWorkspace,
  rootEnvText: initialRootEnvText,
  isRootEnvReadable = true,
  onRootEnvSave,
}: WorkspaceProviderProps) {
  const [tree, setTree] = useState(initialTree);
  const [rootEnvText, setRootEnvText] = useState<string | null>(
    onRootEnvSave ? (initialRootEnvText ?? "") : null,
  );
  const nodesById = useMemo(() => indexNodes(tree), [tree]);
  const redactionKey = useMemo(
    () => envValues(tree, rootEnvText ?? "").join("\n"),
    [tree, rootEnvText],
  );
  useEffect(() => {
    setLogRedactions(redactionKey.split("\n"));
  }, [redactionKey]);
  const databaseIdByTableId = useMemo(() => indexTableParents(tree), [tree]);

  const [connectionStatus, setConnectionStatusMap] = useState<
    Map<string, ConnectionStatus>
  >(() => new Map(initialConnectionStatus));
  const [connections, setConnectionsMap] = useState<
    Map<string, ConnectionConfig>
  >(() => new Map(initialConnections));
  const [databaseSchemas, setDatabaseSchemasMap] = useState<
    Map<string, TableSchema[]>
  >(() => new Map());

  const [expandedIds, setExpandedIds] = useState(
    () => new Set(initialExpandedIds),
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  // The shift-click anchor: the row a range extends from. Set by a replace/toggle click, reused by
  // a following range click.
  const [selectAnchorId, setSelectAnchorId] = useState<string | null>(null);
  // The node currently being renamed inline in the sidebar (null = none).
  const [renamingNodeId, setRenamingNodeId] = useState<string | null>(null);
  const [panes, setPanes] = useState<PanesState>(
    () =>
      initialPanes ??
      singlePane(
        initialOpenTabIds ?? (initialActiveTabId ? [initialActiveTabId] : []),
        initialActiveTabId ?? null,
        DEFAULT_PANE_STATE,
      ),
  );
  const {
    tabIds: openTabIds,
    activeTabId,
    state: { databaseTab: activeDatabaseTab },
  } = focusedPane(panes);
  const focusedPaneId = panes.focusedPaneId;
  const [pendingEdits, setPendingEdits] = useState<PendingMutation[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [sqlBuffers, setSqlBuffers] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [activeScriptByDb, setActiveScriptByDb] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [jsBuffers, setJsBuffers] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [tableFilters, setTableFilters] = useState<Map<string, string>>(
    () => new Map(),
  );
  // The write statements run inside each database's open manual-commit transaction (F12), keyed by
  // db id, in execution order. Appended as each write is sent (SQL Run + table Save), listed by the
  // Commit modal so the user sees exactly what COMMIT will persist, cleared on commit/rollback/
  // disconnect. In-memory only (like tableFilters) - a transaction never outlives the session.
  const [txStatements, setTxStatements] = useState<Map<string, string[]>>(
    () => new Map(),
  );
  const [navHistory, setNavHistory] = useState<NavState>(EMPTY_NAV);
  const [activeJsScriptByDb, setActiveJsScriptByDb] = useState<
    Map<string, string>
  >(() => new Map());
  // The bottom Console log is state (seeded from the prop) so script output appends live; only the
  // Console Clear button wipes it (F7). Prod feeds no prop; tests may seed prior lines.
  const [consoleLinesState, setConsoleLinesState] =
    useState<string[]>(consoleLines);
  // Application file-log lines (F18), parsed on append. Prod feeds none (the log stream pushes at
  // runtime); tests seed via appendLogLine like the console lines.
  const [logLines, setLogLines] = useState<LogLine[]>([]);
  const [splitOrientation, setSplitOrientation] = useState<SplitOrientation>(
    initialSplitOrientation,
  );
  // Layouts are only ever READ as the `defaultLayout` seed at panel mount, never reactively - so
  // the value exposes a STABLE seed (never setState) while the live layout lives in a ref that only
  // saveLayout (an event handler) and the persist effect touch. react-resizable-panels fires
  // onLayoutChanged (-> saveLayout) on every programmatic panel add/remove during a sidebar/console
  // toggle; doing setState there would rebuild the workspace value and re-render the whole shell a
  // second time per toggle (the measured lag). Ref + persist keeps the layout durable, zero render.
  const [layoutsSeed] = useState(initialLayouts);
  const layoutsRef = useRef<Settings["layouts"]>(initialLayouts);
  const [isSidebarVisible, setIsSidebarVisible] = useState(
    !initialSidebarHidden,
  );
  const [isConsoleVisible, setIsConsoleVisible] = useState(
    !initialConsoleHidden,
  );
  const [pendingPanelFocus, setPendingPanelFocus] =
    useState<PanelFocusTarget>(null);
  // JSON / Structure view toggles are per pane (two tables side by side toggle independently),
  // keyed by pane id; a pane with no entry uses the default.
  const [jsonViewByPane, setJsonViewByPane] = useState<Map<string, boolean>>(
    () => new Map(),
  );
  const [structureViewByPane, setStructureViewByPane] = useState<
    Map<string, boolean>
  >(() => new Map());
  const [isMockDataOpen, setIsMockDataOpen] = useState(initialMockDataOpen);
  const [activeEditor, setActiveEditor] = useState<ActiveEditor | null>(null);
  const registerActiveEditor = useCallback(
    (editor: ActiveEditor | null) => setActiveEditor(editor),
    [],
  );
  const [pendingClose, setPendingClose] = useState<PendingClose>(null);
  const dirtyTabIds = useMemo<ReadonlySet<string>>(
    () =>
      new Set(
        activeEditor?.isDirty && activeEditor.scope.kind === "folder"
          ? [activeEditor.scope.id]
          : [],
      ),
    [activeEditor],
  );
  const [isQuickOpenOpen, setIsQuickOpenOpen] = useState(initialQuickOpenOpen);

  // These actions are consumed by the heavy, memoized DataGrid (via table-card's commitEdit). They
  // use functional setters only, so they have no reactive deps - pinning their identity with
  // useCallback([]) keeps commitEdit (and thus the grid's props) stable across unrelated context
  // rebuilds (e.g. a sidebar/console toggle), so the 200-row grid render is skipped, not repeated.
  const pendingEditsRef = useRef(pendingEdits);
  useEffect(() => {
    pendingEditsRef.current = pendingEdits;
  }, [pendingEdits]);
  const upsertPendingEdit = useCallback((edit: PendingMutation) => {
    const message = `table: stage kind=${edit.kind} table_id=${edit.tableId} edit_id=${edit.id}`;
    if (pendingEditsRef.current.some((existing) => existing.id === edit.id)) {
      log.debug(message);
    } else {
      log.info(message);
      pendingEditsRef.current = [...pendingEditsRef.current, edit];
    }
    setPendingEdits((current) =>
      current.some((existing) => existing.id === edit.id)
        ? current.map((existing) => (existing.id === edit.id ? edit : existing))
        : [...current, edit],
    );
  }, []);
  const discardPendingEdit = useCallback((id: string) => {
    log.debug(`table: discard edit_id=${id}`);
    setPendingEdits((current) => current.filter((edit) => edit.id !== id));
  }, []);
  const discardPendingEditsForTable = useCallback(
    (tableId: string) =>
      setPendingEdits((current) =>
        current.filter((edit) => edit.tableId !== tableId),
      ),
    [],
  );
  const discardAllPendingEdits = useCallback(() => {
    log.info(`table: discard count=${pendingEditsRef.current.length}`);
    setPendingEdits([]);
  }, []);
  const setSqlBuffer = useCallback(
    (key: string, sql: string) =>
      setSqlBuffers((current) => new Map(current).set(key, sql)),
    [],
  );
  // Drops a script's in-memory draft so a later document reusing the same buffer key (e.g. a fresh
  // "untitled" after the previous one was renamed) starts blank instead of inheriting stale text.
  const clearSqlBuffer = useCallback(
    (key: string) =>
      setSqlBuffers((current) => {
        if (!current.has(key)) {
          return current;
        }
        const next = new Map(current);
        next.delete(key);
        return next;
      }),
    [],
  );
  const setTableFilter = useCallback(
    (tableId: string, filter: string) =>
      setTableFilters((current) => new Map(current).set(tableId, filter)),
    [],
  );
  // Records one write statement into a database's open-transaction list (F12). Appended in send
  // order as each write is dispatched; the Commit modal lists them.
  const appendTxStatement = useCallback(
    (databaseId: string, sql: string) =>
      setTxStatements((current) =>
        new Map(current).set(databaseId, [
          ...(current.get(databaseId) ?? []),
          sql,
        ]),
      ),
    [],
  );
  // Drops a database's recorded transaction statements (on commit / rollback / disconnect).
  const clearTxStatements = useCallback(
    (databaseId: string) =>
      setTxStatements((current) => {
        if (!current.has(databaseId)) {
          return current;
        }
        const next = new Map(current);
        next.delete(databaseId);
        return next;
      }),
    [],
  );
  const setActiveScript = useCallback(
    (databaseId: string, name: string) =>
      setActiveScriptByDb((current) => new Map(current).set(databaseId, name)),
    [],
  );
  const setJsBuffer = useCallback(
    (key: string, code: string) =>
      setJsBuffers((current) => new Map(current).set(key, code)),
    [],
  );
  const clearJsBuffer = useCallback(
    (key: string) =>
      setJsBuffers((current) => {
        if (!current.has(key)) {
          return current;
        }
        const next = new Map(current);
        next.delete(key);
        return next;
      }),
    [],
  );
  const setActiveJsScript = useCallback(
    (databaseId: string, name: string) =>
      setActiveJsScriptByDb((current) =>
        new Map(current).set(databaseId, name),
      ),
    [],
  );
  const appendConsoleLine = useCallback(
    (line: string) => setConsoleLinesState((current) => [...current, line]),
    [],
  );
  const clearConsole = useCallback(() => setConsoleLinesState([]), []);
  const appendLogLine = useCallback(
    (raw: string, level?: number) =>
      setLogLines((current) => [...current, parseLogLine(raw, level)]),
    [],
  );
  const clearLogLines = useCallback(() => setLogLines([]), []);
  // saveLayout persists a panel-group layout WITHOUT setState (layouts are read only as the
  // defaultLayout seed). It writes the ref and re-persists the full chrome payload, which it reads
  // from persistPayloadRef (kept current by the render below) so this stays a stable useCallback
  // with no reactive deps - a layout write never rebuilds the workspace value.
  const persistPayloadRef = useRef<Omit<
    Settings,
    "theme" | "shortcuts" | "windowFullscreen" | "rowLimit"
  > | null>(null);
  const onPersistRef = useRef(onPersist);
  useEffect(() => {
    onPersistRef.current = onPersist;
  }, [onPersist]);
  const saveLayout = useCallback(
    (group: PanelGroupKey, layout: PanelLayout) => {
      const current = layoutsRef.current[group];
      if (JSON.stringify(current) === JSON.stringify(layout)) {
        return;
      }
      layoutsRef.current = { ...layoutsRef.current, [group]: layout };
      log.debug(`layout: save group=${group}`);
      const payload = persistPayloadRef.current;
      if (payload && onPersistRef.current) {
        onPersistRef.current({ ...payload, layouts: layoutsRef.current });
      }
    },
    [],
  );

  // Imperative handles for the mounted resizable panel groups, keyed by group. A keyboard/palette
  // resize reads a group's handle to getLayout()/setLayout() it (setLayout fires onLayoutChanged ->
  // saveLayout, so the resize persists for free). Ref-based: never persisted, never reactive.
  const panelGroups = useRef<Map<PanelGroupKey, GroupImperativeHandle>>(
    new Map(),
  );
  const registerPanelGroup = useCallback(
    (key: PanelGroupKey, handle: GroupImperativeHandle | null) => {
      if (handle) {
        panelGroups.current.set(key, handle);
        return;
      }
      panelGroups.current.delete(key);
    },
    [],
  );
  const getPanelGroup = useCallback(
    (key: PanelGroupKey) => panelGroups.current.get(key) ?? null,
    [],
  );

  const clearHistory = useCallback(() => setHistory([]), []);
  const addHistoryEntry = useCallback(
    (entry: HistoryEntry) =>
      setHistory((current) =>
        current.some((existing) => existing.id === entry.id)
          ? current
          : [entry, ...current].slice(0, 100),
      ),
    [],
  );

  const settingsContext = useSettingsOptional();
  // Read through a ref: a settings write (chrome toggle) must not rebuild the workspace value.
  const settingsRef = useRef(settingsContext);
  useEffect(() => {
    settingsRef.current = settingsContext;
  });

  const value = useMemo<WorkspaceContextValue>(() => {
    const openNode = (id: string) => {
      if (!nodesById.has(id)) {
        return;
      }
      log.info(`tab: open node_id=${id}`);
      setPanes((current) => openTab(current, current.focusedPaneId, id));
    };

    const openSettings = () => {
      log.info("tab: open settings");
      setPanes((current) =>
        openTab(current, current.focusedPaneId, SETTINGS_TAB_ID),
      );
    };

    const saveRootEnv = async (text: string) => {
      if (!onRootEnvSave || !isRootEnvReadable) {
        return false;
      }
      const written = await onRootEnvSave(text);
      if (!written.ok) {
        logError("workspace: dotenv save failed scope=root", written.error);
        toast.error("Failed to save .env");
        return false;
      }
      setRootEnvText(text);
      log.info(
        `workspace: dotenv save scope=root keys=${parseDotenv(text).size}`,
      );
      toast("Saved");
      return true;
    };

    const requestClose = (
      tabIds: string[],
      close: () => void,
      kind: CloseKind = "one",
    ) => {
      const dirtyIds = tabIds.filter((id) => dirtyTabIds.has(id));
      if (dirtyIds.length === 0) {
        close();
        return;
      }
      log.info(`tab: close pending unsaved node_id=${dirtyIds[0]}`);
      setPendingClose({
        kind,
        tabId: dirtyIds[0],
        dirtyCount: dirtyIds.length,
        close,
      });
    };

    const closeTab = (id: string) =>
      requestClose([id], () => {
        if (openTabIds.includes(id)) {
          log.info(`tab: close node_id=${id}`);
        }
        setPanes((current) => closePaneTab(current, current.focusedPaneId, id));
      });

    // Remove one or more tree nodes in a single pass: drop each from the tree, close any tab a
    // removed database (or a database inside a removed folder) had open, and forget its connection.
    // The single-row delete and the bulk multi-select delete both flow through here.
    const removeNodes = (ids: string[]) => {
      log.info(`tree: delete count=${ids.length}`);
      const removedDbIds = ids.flatMap((id) => {
        const node = findNode(tree, id);
        return node ? databaseIdsIn(node) : [id];
      });
      const removedFolderIds = ids.flatMap((id) => {
        const node = findNode(tree, id);
        return node ? folderIds([node]) : [];
      });
      setTree((current) =>
        ids.reduce((acc, id) => removeNodeFromTree(acc, id), current),
      );
      setSelectedIds((current) => {
        if (ids.every((id) => !current.has(id))) {
          return current;
        }
        const next = new Set(current);
        ids.forEach((id) => {
          next.delete(id);
        });
        return next;
      });
      setPanes((current) =>
        [...removedDbIds, ...removedFolderIds].reduce(
          removeTabEverywhere,
          current,
        ),
      );
      if (removedDbIds.length > 0) {
        setConnectionsMap((current) => {
          const next = new Map(current);
          removedDbIds.forEach((dbId) => {
            next.delete(dbId);
          });
          return next;
        });
        setConnectionStatusMap((current) => {
          const next = new Map(current);
          removedDbIds.forEach((dbId) => {
            next.delete(dbId);
          });
          return next;
        });
      }
    };

    return {
      tree,
      consoleLines: consoleLinesState,
      expandedIds,
      openTabIds,
      activeTabId,
      activeDatabaseTab,
      nodesById,
      databaseIdByTableId,
      activeNode:
        activeTabId !== null ? (nodesById.get(activeTabId) ?? null) : null,
      toggleExpand: (id) => {
        log.debug(
          `tree: ${expandedIds.has(id) ? "collapse" : "expand"} node_id=${id}`,
        );
        setExpandedIds((current) => toggleInSet(current, id));
      },
      collapseAll: () => {
        log.info("tree: collapse all");
        setExpandedIds(new Set());
      },
      // Folders only: an expanded database connects (see tree-row), so expanding them all would
      // open every connection in the workspace.
      expandAllFolders: () => {
        log.info("tree: expand all folders");
        setExpandedIds((current) => new Set([...current, ...folderIds(tree)]));
      },
      collapseSelected: () => {
        log.info(`tree: collapse selected count=${selectedIds.size}`);
        setExpandedIds((current) => {
          const next = new Set(current);
          for (const id of selectedIds) {
            next.delete(id);
          }
          return next;
        });
      },
      expandSelected: () => {
        log.info(`tree: expand selected count=${selectedIds.size}`);
        setExpandedIds((current) => new Set([...current, ...selectedIds]));
      },
      openNode,
      openSettings,
      setActiveTab: (id) =>
        setPanes((current) => openTab(current, current.focusedPaneId, id)),
      closeTab,
      closeOtherTabs: (keepId) =>
        requestClose(
          openTabIds.filter((id) => id !== keepId),
          () => {
            log.info(`tab: close others keep_id=${keepId}`);
            setPanes((current) =>
              closeOtherPaneTabs(current, current.focusedPaneId, keepId),
            );
          },
          "others",
        ),
      closeAllTabs: () =>
        requestClose(
          openTabIds,
          () => {
            log.info(`tab: close all count=${openTabIds.length}`);
            setPanes((current) =>
              closeAllPaneTabs(current, current.focusedPaneId),
            );
          },
          "all",
        ),
      registerActiveEditor,
      dirtyTabIds,
      saveActive: () => {
        if (!activeEditor) {
          return;
        }
        if (activeEditor.isDirty) {
          activeEditor.save();
          return;
        }
        toast("Saved");
      },
      requestClose,
      pendingClose,
      popupCanSave: activeEditor === null || activeEditor.canSave,
      confirmPendingClose: () => {
        if (pendingClose === null) {
          return;
        }
        log.info(
          `tab: close confirm choice=discard node_id=${pendingClose.tabId}`,
        );
        pendingClose.close();
        setPendingClose(null);
      },
      savePendingClose: () => {
        if (pendingClose === null || (activeEditor && !activeEditor.canSave)) {
          return;
        }
        log.info(
          `tab: close confirm choice=save node_id=${pendingClose.tabId}`,
        );
        activeEditor?.save();
        pendingClose.close();
        setPendingClose(null);
      },
      cancelPendingClose: () => {
        log.info("tab: close confirm choice=cancel");
        setPendingClose(null);
      },
      setDatabaseTab: (tab) =>
        setPanes((current) =>
          setPaneDatabaseTab(current, current.focusedPaneId, tab),
        ),
      newTab: () => log.info("tab: new"),
      addDatabase: (parentId) => {
        const id = crypto.randomUUID();
        log.info(
          `tree: add database database_id=${id} parent_id=${parentId ?? "root"}`,
        );
        setTree((current) =>
          parentId
            ? insertNode(
                current,
                parentId,
                Number.MAX_SAFE_INTEGER,
                newDatabaseNode(id),
              )
            : [...current, newDatabaseNode(id)],
        );
        if (parentId) {
          setExpandedIds((current) => new Set(current).add(parentId));
        }
        setConnectionStatusMap((current) => new Map(current).set(id, "idle"));
        setPanes((current) =>
          setPaneDatabaseTab(
            openTab(current, current.focusedPaneId, id),
            current.focusedPaneId,
            "settings",
          ),
        );
      },
      addFolder: (name) => {
        const id = crypto.randomUUID();
        log.info(`tree: add folder folder_id=${id}`);
        setTree((current) => [...current, newFolderNode(id, name)]);
      },
      createFolder: (parentId) => {
        const id = crypto.randomUUID();
        const folder = newFolderNode(id, "New folder");
        log.info(`tree: create folder folder_id=${id}`);
        setTree((current) =>
          parentId
            ? insertNode(current, parentId, Number.MAX_SAFE_INTEGER, folder)
            : [...current, folder],
        );
        if (parentId) {
          setExpandedIds((current) => new Set(current).add(parentId));
        }
        // Open the inline editor so the user names it immediately, requi-style.
        setRenamingNodeId(id);
      },
      moveNode: (dragId, target) => {
        log.info(`tree: move node_id=${dragId} count=1`);
        setTree((current) => moveTreeNode(current, dragId, target));
      },
      moveNodes: (dragIds, target) => {
        log.info(`tree: move node_id=${dragIds[0]} count=${dragIds.length}`);
        setTree((current) => moveTreeNodes(current, dragIds, target));
      },
      renameDatabase: (id, name) => {
        log.info(`tree: rename node_id=${id}`);
        setTree((current) => renameNodeInTree(current, id, name));
      },
      renameNode: (id, name) => {
        if (name.trim() === "") {
          setRenamingNodeId(null);
          return;
        }
        log.info(`tree: rename node_id=${id}`);
        setTree((current) => renameNodeInTree(current, id, name.trim()));
        setRenamingNodeId(null);
      },
      renamingNodeId,
      beginRename: (id) => setRenamingNodeId(id),
      cancelRename: () => setRenamingNodeId(null),
      setDatabaseAccent: (id, color) => {
        log.info(`settings: accent database_id=${id} value=${color ?? "none"}`);
        setTree((current) => setAccentColor(current, id, color));
      },
      setDatabaseReadOnly: (id, readOnly) => {
        log.info(`settings: read_only database_id=${id} value=${readOnly}`);
        setTree((current) => setReadOnly(current, id, readOnly));
      },
      setDatabaseDefaultSchema: (id, defaultSchema) => {
        log.info(
          `settings: default_schema database_id=${id} value=${defaultSchema ?? "all"}`,
        );
        setTree((current) => setDefaultSchema(current, id, defaultSchema));
      },
      setDatabaseManualCommit: (id, manualCommit) => {
        log.info(
          `settings: manual_commit database_id=${id} value=${manualCommit}`,
        );
        setTree((current) => setManualCommit(current, id, manualCommit));
      },
      setDatabaseVariables: (id, variables) => {
        const node = nodesById.get(id);
        const previous = node?.kind === "database" ? node.variables.length : 0;
        const message = `variables: edit database_id=${id} count=${variables.length}`;
        if (previous === variables.length) {
          log.debug(message);
        } else {
          log.info(message);
        }
        setTree((current) => setVariables(current, id, variables));
      },
      rootEnvText,
      isRootEnvReadable,
      saveRootEnv,
      envFor: (nodeId) => effectiveEnv(tree, rootEnvText ?? "", nodeId),
      setTokenValue: (target, value) => {
        if (target.folderId === null) {
          log.info("workspace: dotenv set scope=root");
          void saveRootEnv(
            setDotenvValue(rootEnvText ?? "", target.key, value),
          );
          return;
        }
        const folder = nodesById.get(target.folderId);
        if (folder?.kind !== "folder") {
          return;
        }
        log.info(
          `workspace: dotenv set scope=folder folder_id=${target.folderId}`,
        );
        const dotenv = setDotenvValue(folder.dotenv ?? "", target.key, value);
        setTree((current) => setFolderDotenv(current, folder.id, dotenv));
        toast("Saved");
      },
      revealTokenSource: (target) => {
        if (target.folderId === null) {
          log.info("workspace: dotenv reveal scope=root");
          settingsRef.current?.saveSettingsSection("env");
          openSettings();
          return;
        }
        log.info(
          `workspace: dotenv reveal scope=folder folder_id=${target.folderId}`,
        );
        openNode(target.folderId);
      },
      setFolderEnv: (folderId, rows) => {
        const dotenv = serializeDotenv(rows);
        log.info(
          `workspace: dotenv save scope=folder folder_id=${folderId} keys=${parseDotenv(dotenv).size}`,
        );
        setTree((current) => setFolderDotenv(current, folderId, dotenv));
        toast("Saved");
      },
      saveScript: (databaseId, name, sql) => {
        const trimmed = name.trim();
        const node = nodesById.get(databaseId);
        if (node?.kind !== "database") {
          return false;
        }
        if (node.savedScripts.some((script) => script.name === trimmed)) {
          return false;
        }
        setTree((current) =>
          addSavedScript(current, databaseId, { name: trimmed, sql }),
        );
        return true;
      },
      updateScript: (databaseId, name, sql) =>
        setTree((current) => updateSavedScript(current, databaseId, name, sql)),
      renameScript: (databaseId, oldName, newName) => {
        const trimmed = newName.trim();
        const node = nodesById.get(databaseId);
        if (node?.kind !== "database") {
          return false;
        }
        if (
          trimmed !== oldName &&
          node.savedScripts.some((script) => script.name === trimmed)
        ) {
          return false;
        }
        setTree((current) =>
          renameSavedScript(current, databaseId, oldName, trimmed),
        );
        return true;
      },
      deleteScript: (databaseId, name) =>
        setTree((current) => removeSavedScript(current, databaseId, name)),
      activeScriptByDb,
      setActiveScript,
      sqlBuffers,
      setSqlBuffer,
      clearSqlBuffer,
      tableFilters,
      setTableFilter,
      txStatements,
      appendTxStatement,
      clearTxStatements,
      navigateTo: (target) => {
        const from = {
          tableId: activeTabId ?? "",
          filter: (activeTabId && tableFilters.get(activeTabId)) || "",
        };
        log.info(`nav: follow fk table_id=${target.tableId}`);
        setNavHistory((current) => pushNavigation(current, from, target));
        setTableFilters((current) =>
          new Map(current).set(target.tableId, target.filter),
        );
        openNode(target.tableId);
      },
      goBack: () => {
        const next = goBackNav(navHistory);
        if (next === navHistory) {
          return;
        }
        const entry = currentEntry(next);
        log.info(`nav: back table_id=${entry?.tableId ?? ""}`);
        setNavHistory(next);
        if (entry) {
          setTableFilters((current) =>
            new Map(current).set(entry.tableId, entry.filter),
          );
          openNode(entry.tableId);
        }
      },
      goForward: () => {
        const next = goForwardNav(navHistory);
        if (next === navHistory) {
          return;
        }
        const entry = currentEntry(next);
        log.info(`nav: forward table_id=${entry?.tableId ?? ""}`);
        setNavHistory(next);
        if (entry) {
          setTableFilters((current) =>
            new Map(current).set(entry.tableId, entry.filter),
          );
          openNode(entry.tableId);
        }
      },
      canGoBack: canGoBack(navHistory),
      canGoForward: canGoForward(navHistory),
      saveJsScript: (databaseId, name, code) => {
        const trimmed = name.trim();
        const node = nodesById.get(databaseId);
        if (node?.kind !== "database") {
          return false;
        }
        if (node.savedJsScripts.some((script) => script.name === trimmed)) {
          return false;
        }
        setTree((current) =>
          addSavedJsScript(current, databaseId, { name: trimmed, code }),
        );
        return true;
      },
      updateJsScript: (databaseId, name, code) =>
        setTree((current) =>
          updateSavedJsScript(current, databaseId, name, code),
        ),
      renameJsScript: (databaseId, oldName, newName) => {
        const trimmed = newName.trim();
        const node = nodesById.get(databaseId);
        if (node?.kind !== "database") {
          return false;
        }
        if (
          trimmed !== oldName &&
          node.savedJsScripts.some((script) => script.name === trimmed)
        ) {
          return false;
        }
        setTree((current) =>
          renameSavedJsScript(current, databaseId, oldName, trimmed),
        );
        return true;
      },
      deleteJsScript: (databaseId, name) =>
        setTree((current) => removeSavedJsScript(current, databaseId, name)),
      activeJsScriptByDb,
      setActiveJsScript,
      jsBuffers,
      setJsBuffer,
      clearJsBuffer,
      appendConsoleLine,
      clearConsole,
      accentColorFor: (id) => {
        const node = nodesById.get(id);
        if (!node) {
          return null;
        }
        if (node.kind === "database") {
          return node.accentColor;
        }
        const databaseId = databaseIdByTableId.get(id);
        const database = databaseId ? nodesById.get(databaseId) : undefined;
        return database?.kind === "database" ? database.accentColor : null;
      },
      removeNode: (id) => removeNodes([id]),
      removeNodes,
      selectedIds,
      selectInTree: (id, mode) => {
        log.debug(`tree: select node_id=${id} mode=${mode}`);
        if (mode === "toggle") {
          setSelectedIds((current) => toggleInSet(current, id));
          setSelectAnchorId(id);
          return;
        }
        if (mode === "range" && selectAnchorId !== null) {
          const ordered = flattenSelectable(tree, expandedIds);
          setSelectedIds(new Set(rangeBetween(ordered, selectAnchorId, id)));
          return;
        }
        setSelectedIds(new Set([id]));
        setSelectAnchorId(id);
      },
      clearSelection: () => {
        setSelectedIds(new Set());
        setSelectAnchorId(null);
      },
      connectionStatus,
      connections,
      databaseSchemas,
      setConnectionStatus: (id, status) =>
        setConnectionStatusMap((current) => new Map(current).set(id, status)),
      setConnection: (id, config) =>
        setConnectionsMap((current) => new Map(current).set(id, config)),
      removeConnection: (id) => {
        setConnectionsMap((current) => {
          const next = new Map(current);
          next.delete(id);
          return next;
        });
        setDatabaseSchemasMap((current) => {
          const next = new Map(current);
          next.delete(id);
          return next;
        });
      },
      setDatabaseSchema: (id, schema) =>
        setDatabaseSchemasMap((current) => new Map(current).set(id, schema)),
      updateDatabaseConfig: (id, config) =>
        setTree((current) => applyDatabaseConfig(current, id, config)),
      setDatabaseTables: (id, tables) =>
        setTree((current) =>
          replaceDatabaseTables(current, id, tablesFromRefs(id, tables)),
        ),
      setDatabaseViews: (id, views) =>
        setTree((current) => replaceDatabaseViews(current, id, views)),
      pendingEdits,
      upsertPendingEdit,
      discardPendingEdit,
      discardPendingEditsForTable,
      discardAllPendingEdits,
      history,
      addHistoryEntry,
      clearHistory,
      splitOrientation,
      toggleSplitOrientation: () => {
        log.info(
          `layout: split orientation=${splitOrientation === "horizontal" ? "vertical" : "horizontal"}`,
        );
        setSplitOrientation((current) =>
          current === "horizontal" ? "vertical" : "horizontal",
        );
      },
      panes,
      updatePanes: setPanes,
      focusPane: (paneId) =>
        setPanes((current) => focusPaneIn(current, paneId)),
      splitPane: (orientation) => {
        const paneId = crypto.randomUUID();
        log.info(`layout: split pane orientation=${orientation}`);
        setPanes((current) =>
          splitPaneIn(current, current.focusedPaneId, orientation, {
            paneId,
            splitId: crypto.randomUUID(),
          }),
        );
        return paneId;
      },
      closePane: () => {
        log.info("layout: close pane");
        if (paneCount(panes) < 2) {
          return null;
        }
        setPanes((current) => removePane(current, current.focusedPaneId));
        return removePane(panes, panes.focusedPaneId).focusedPaneId;
      },
      focusPaneInDirection: (direction) => {
        const target = paneInDirection(panes, panes.focusedPaneId, direction);
        if (target !== null) {
          log.info(`layout: focus pane direction=${direction}`);
          setPanes((current) => focusPaneIn(current, target));
        }
        return target;
      },
      setPaneSplitRatio: (splitId, ratio) =>
        setPanes((current) => setSplitRatio(current, splitId, ratio)),
      layouts: layoutsSeed,
      saveLayout,
      registerPanelGroup,
      getPanelGroup,
      onOpenWorkspace,
    };
  }, [
    panes,
    layoutsSeed,
    saveLayout,
    registerPanelGroup,
    getPanelGroup,
    tree,
    rootEnvText,
    isRootEnvReadable,
    onRootEnvSave,
    activeEditor,
    registerActiveEditor,
    dirtyTabIds,
    pendingClose,
    consoleLinesState,
    expandedIds,
    selectedIds,
    selectAnchorId,
    renamingNodeId,
    openTabIds,
    activeTabId,
    activeDatabaseTab,
    nodesById,
    databaseIdByTableId,
    connectionStatus,
    connections,
    databaseSchemas,
    pendingEdits,
    history,
    splitOrientation,
    activeScriptByDb,
    setActiveScript,
    sqlBuffers,
    setSqlBuffer,
    clearSqlBuffer,
    tableFilters,
    setTableFilter,
    txStatements,
    appendTxStatement,
    clearTxStatements,
    navHistory,
    activeJsScriptByDb,
    setActiveJsScript,
    jsBuffers,
    setJsBuffer,
    clearJsBuffer,
    appendConsoleLine,
    clearConsole,
    upsertPendingEdit,
    discardPendingEdit,
    discardPendingEditsForTable,
    discardAllPendingEdits,
    addHistoryEntry,
    clearHistory,
    onOpenWorkspace,
  ]);

  // Split-out chrome value: rebuilds ONLY when a visibility bool flips (functional-setter toggles
  // are stable), so a sidebar/console toggle never rebuilds the big workspace value above.
  const chromeValue = useMemo<ChromeContextValue>(
    () => ({
      isSidebarVisible,
      // Toggling visible moves focus into the panel (arrows work immediately);
      // toggling hidden returns focus to the content area so it never sticks on the
      // unmounted panel.
      toggleSidebar: () => {
        log.info(`layout: sidebar visible=${!isSidebarVisible}`);
        setIsSidebarVisible((current) => {
          setPendingPanelFocus(current ? "content" : "sidebar");
          return !current;
        });
      },
      isConsoleVisible,
      toggleConsole: () => {
        log.info(`layout: console visible=${!isConsoleVisible}`);
        setIsConsoleVisible((current) => {
          setPendingPanelFocus(current ? "content" : "console");
          return !current;
        });
      },
      pendingPanelFocus,
      requestPanelFocus: (target) => setPendingPanelFocus(target),
      consumePanelFocus: () => setPendingPanelFocus(null),
    }),
    [isSidebarVisible, isConsoleVisible, pendingPanelFocus],
  );

  const paneViewsValue = useMemo<PaneViewsContextValue>(() => {
    const isJsonViewIn = (paneId: string) =>
      jsonViewByPane.get(paneId) ?? initialJsonView;
    const isStructureViewIn = (paneId: string) =>
      structureViewByPane.get(paneId) ?? false;
    return {
      jsonView: (paneId) => ({
        isJsonView: isJsonViewIn(paneId),
        toggleJsonView: () => {
          log.info(`table: json view ${isJsonViewIn(paneId) ? "off" : "on"}`);
          setJsonViewByPane((current) =>
            new Map(current).set(
              paneId,
              !(current.get(paneId) ?? initialJsonView),
            ),
          );
        },
      }),
      structureView: (paneId) => ({
        isStructureView: isStructureViewIn(paneId),
        toggleStructureView: () => {
          log.info(
            `table: structure view ${isStructureViewIn(paneId) ? "off" : "on"}`,
          );
          setStructureViewByPane((current) =>
            new Map(current).set(paneId, !(current.get(paneId) ?? false)),
          );
        },
      }),
    };
  }, [jsonViewByPane, structureViewByPane, initialJsonView]);

  const jsonViewValue = useMemo<JsonViewContextValue>(
    () => paneViewsValue.jsonView(focusedPaneId),
    [paneViewsValue, focusedPaneId],
  );

  const structureViewValue = useMemo<StructureViewContextValue>(
    () => paneViewsValue.structureView(focusedPaneId),
    [paneViewsValue, focusedPaneId],
  );

  const mockDataValue = useMemo<MockDataContextValue>(
    () => ({
      isMockDataOpen,
      openMockData: () => {
        log.info("mock: open");
        setIsMockDataOpen(true);
      },
      closeMockData: () => setIsMockDataOpen(false),
    }),
    [isMockDataOpen],
  );

  const quickOpenValue = useMemo<QuickOpenContextValue>(
    () => ({
      isQuickOpenOpen,
      openQuickOpen: () => {
        log.info("palette: quick open");
        setIsQuickOpenOpen(true);
      },
      closeQuickOpen: () => setIsQuickOpenOpen(false),
    }),
    [isQuickOpenOpen],
  );

  const logLinesValue = useMemo<LogLinesContextValue>(
    () => ({ logLines, appendLogLine, clearLogLines }),
    [logLines, appendLogLine, clearLogLines],
  );

  // The current chrome payload, minus layouts (which saveLayout owns via layoutsRef). Kept in a ref
  // so saveLayout can re-persist with the latest chrome without being a reactive dep.
  const chromePayload = useMemo(
    () => ({
      version: 1 as const,
      sidebarHidden: !isSidebarVisible,
      consoleHidden: !isConsoleVisible,
      splitOrientation,
      layouts: layoutsSeed,
      expandedIds: [...expandedIds],
      openTabIds,
      activeTabId,
      panes,
    }),
    [
      isSidebarVisible,
      isConsoleVisible,
      splitOrientation,
      layoutsSeed,
      expandedIds,
      openTabIds,
      activeTabId,
      panes,
    ],
  );

  useEffect(() => {
    // Persist with the LIVE layouts (ref), and stash the payload so saveLayout can re-persist chrome
    // without a reactive dep. The payload's own `layouts` field (the seed) is overridden here.
    const withLiveLayouts = { ...chromePayload, layouts: layoutsRef.current };
    persistPayloadRef.current = withLiveLayouts;
    if (onPersist) {
      onPersist(withLiveLayouts);
    }
  }, [onPersist, chromePayload]);

  useEffect(() => {
    if (onTreeChange) {
      onTreeChange(tree);
    }
  }, [onTreeChange, tree]);

  // Subscribe the injected log stream to appendLogLine once on mount (appendLogLine has stable
  // identity). The subscribe resolves async, so an unsubscribe that lands after unmount is called
  // immediately via the disposed flag. Defaults to the noop stream (browser/test).
  useEffect(() => {
    const stream = logStream ?? createNoopLogStream();
    let disposed = false;
    let unsubscribe: (() => void) | null = null;
    stream.subscribe(appendLogLine).then((fn) => {
      if (disposed) {
        fn();
        return;
      }
      unsubscribe = fn;
    });
    return () => {
      disposed = true;
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [logStream, appendLogLine]);

  return (
    <WorkspaceContext.Provider value={value}>
      <ChromeContext.Provider value={chromeValue}>
        <JsonViewContext.Provider value={jsonViewValue}>
          <StructureViewContext.Provider value={structureViewValue}>
            <MockDataContext.Provider value={mockDataValue}>
              <QuickOpenContext.Provider value={quickOpenValue}>
                <LogLinesContext.Provider value={logLinesValue}>
                  <PaneViewsContext.Provider value={paneViewsValue}>
                    {children}
                  </PaneViewsContext.Provider>
                </LogLinesContext.Provider>
              </QuickOpenContext.Provider>
            </MockDataContext.Provider>
          </StructureViewContext.Provider>
        </JsonViewContext.Provider>
      </ChromeContext.Provider>
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const value = useContext(WorkspaceContext);
  if (!value) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider");
  }
  return value;
}

export function useChrome(): ChromeContextValue {
  const value = useContext(ChromeContext);
  if (!value) {
    throw new Error("useChrome must be used within a WorkspaceProvider");
  }
  return value;
}

// Optional so a component outside the provider (isolated test) still renders; the JSON view toggle
// is only meaningful inside the workspace.
export function useJsonView(): JsonViewContextValue {
  return (
    useContext(JsonViewContext) ?? {
      isJsonView: false,
      toggleJsonView: () => {},
    }
  );
}

// Optional (like useJsonView) so a component rendered outside the provider still works; the
// Structure view toggle is only meaningful inside the workspace.
export function useStructureView(): StructureViewContextValue {
  return (
    useContext(StructureViewContext) ?? {
      isStructureView: false,
      toggleStructureView: () => {},
    }
  );
}

// Optional (like useStructureView) so a component rendered outside the provider still works; the
// mock-data dialog is only meaningful inside the workspace.
export function useMockData(): MockDataContextValue {
  return (
    useContext(MockDataContext) ?? {
      isMockDataOpen: false,
      openMockData: () => {},
      closeMockData: () => {},
    }
  );
}

// Optional (like the other isolated hooks) so a component rendered outside the provider still works.
export function useQuickOpen(): QuickOpenContextValue {
  return (
    useContext(QuickOpenContext) ?? {
      isQuickOpenOpen: false,
      openQuickOpen: () => {},
      closeQuickOpen: () => {},
    }
  );
}

// Optional (like the other isolated hooks) so a component rendered outside the provider still
// works; the application log stream is only meaningful inside the workspace.
export function useLogLines(): LogLinesContextValue {
  return (
    useContext(LogLinesContext) ?? {
      logLines: [],
      appendLogLine: () => {},
      clearLogLines: () => {},
    }
  );
}

// Re-provides the workspace for ONE pane's subtree: the tab fields + tab actions point at that pane
// (not the focused one), so the tab bar and the cards render unchanged inside each pane.
export function PaneScope({
  paneId,
  children,
}: {
  paneId: string;
  children: ReactNode;
}) {
  const workspace = useWorkspace();
  const paneViews = useContext(PaneViewsContext);
  const { panes, updatePanes, nodesById } = workspace;
  const pane = panes.panes[paneId];
  const value = useMemo<WorkspaceContextValue | null>(() => {
    if (!pane) {
      return null;
    }
    const requestPaneClose = (
      tabIds: string[],
      close: () => void,
      kind?: CloseKind,
    ) => {
      if (paneId !== panes.focusedPaneId) {
        close();
        return;
      }
      workspace.requestClose(tabIds, close, kind);
    };
    return {
      ...workspace,
      openTabIds: pane.tabIds,
      activeTabId: pane.activeTabId,
      activeDatabaseTab: pane.state.databaseTab,
      activeNode:
        pane.activeTabId !== null
          ? (nodesById.get(pane.activeTabId) ?? null)
          : null,
      setActiveTab: (id) =>
        updatePanes((current) =>
          openTab(focusPaneIn(current, paneId), paneId, id),
        ),
      closeTab: (id) =>
        requestPaneClose([id], () => {
          log.info(`tab: close node_id=${id}`);
          updatePanes((current) => closePaneTab(current, paneId, id));
        }),
      closeOtherTabs: (keepId) =>
        requestPaneClose(
          pane.tabIds.filter((id) => id !== keepId),
          () => {
            log.info(`tab: close others keep_id=${keepId}`);
            updatePanes((current) =>
              closeOtherPaneTabs(current, paneId, keepId),
            );
          },
          "others",
        ),
      closeAllTabs: () =>
        requestPaneClose(
          pane.tabIds,
          () => {
            log.info(`tab: close all count=${pane.tabIds.length}`);
            updatePanes((current) => closeAllPaneTabs(current, paneId));
          },
          "all",
        ),
      setDatabaseTab: (tab) =>
        updatePanes((current) => setPaneDatabaseTab(current, paneId, tab)),
    };
  }, [workspace, pane, paneId, panes.focusedPaneId, nodesById, updatePanes]);
  const jsonView = useMemo(
    () => paneViews?.jsonView(paneId) ?? null,
    [paneViews, paneId],
  );
  const structureView = useMemo(
    () => paneViews?.structureView(paneId) ?? null,
    [paneViews, paneId],
  );
  if (value === null) {
    return null;
  }
  return (
    <WorkspaceContext.Provider value={value}>
      <JsonViewContext.Provider value={jsonView}>
        <StructureViewContext.Provider value={structureView}>
          {children}
        </StructureViewContext.Provider>
      </JsonViewContext.Provider>
    </WorkspaceContext.Provider>
  );
}
