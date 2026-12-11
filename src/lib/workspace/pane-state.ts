import {
  mergePanes as mergeSharedPanes,
  type PanesState as SharedPanesState,
  setPaneState,
} from "@pziel/pureui";
import type { DatabaseTab } from "@/components/workspace/workspace-context";

// purequery's per-pane app state for the shared @pziel/pureui panes: which database sub-tab the
// pane shows.
export type PaneState = { databaseTab: DatabaseTab };

export type PanesState = SharedPanesState<PaneState>;

export const DEFAULT_PANE_STATE: PaneState = { databaseTab: "sql" };

const DATABASE_TABS = new Set<string>([
  "sql",
  "views",
  "procedures",
  "functions",
  "triggers",
  "sequences",
  "script",
  "settings",
  "query",
  "variables",
]);

export function mergePaneState(raw: unknown): PaneState {
  const databaseTab =
    typeof raw === "object" && raw !== null && "databaseTab" in raw
      ? raw.databaseTab
      : undefined;
  return typeof databaseTab === "string" && DATABASE_TABS.has(databaseTab)
    ? { databaseTab: databaseTab as DatabaseTab }
    : DEFAULT_PANE_STATE;
}

export function mergePanes(value: unknown): PanesState | null {
  return mergeSharedPanes(value, mergePaneState);
}

export function setDatabaseTab(
  state: PanesState,
  paneId: string,
  databaseTab: DatabaseTab,
): PanesState {
  return setPaneState(state, paneId, (current) =>
    current.databaseTab === databaseTab ? current : { ...current, databaseTab },
  );
}
