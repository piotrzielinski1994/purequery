import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { fixtureTree } from "@/components/workspace/__tests__/fixtures";
import {
  useWorkspace,
  WorkspaceProvider,
} from "@/components/workspace/workspace-context";
import { WorkspaceLayout } from "@/components/workspace/workspace-layout";
import { createInMemorySettingsStore } from "@/lib/settings/in-memory-store";
import { DEFAULT_SETTINGS } from "@/lib/settings/settings";
import { SettingsProvider } from "@/lib/settings/settings-context";
import { ThemeProvider } from "@/lib/theme/theme-context";
import type { ConnectionConfig, TreeNode } from "@/lib/workspace/model";

// Full-app harness for the STACK-F1 trigger tests (palette, shortcuts, tab menus): the real
// settings + theme + workspace providers around the real WorkspaceLayout, over the shared fixture
// tree. app_db (db-app) is connected, so its tables (tbl-users, tbl-orders) render as LIVE tables
// fed by the mocked `@/lib/tauri` boundary each test file declares (`@/test/tauri-mock`).

export const APP_DB_CONFIG: ConnectionConfig = {
  engine: "postgres",
  host: "localhost",
  port: 5432,
  database: "app",
  user: "app_user",
  password: "app-secret",
};

// Navigation history is set up through the provider's own nav actions (the same functions the
// FK "Go to" item and the back/forward triggers call), so a test can reach a canGoBack /
// canGoForward state without the FK-structure plumbing.
function NavProbe() {
  const { navigateTo, goBack } = useWorkspace();
  return (
    <div>
      <button
        type="button"
        onClick={() => navigateTo({ tableId: "tbl-orders", filter: "" })}
      >
        probe: navigate to orders
      </button>
      <button type="button" onClick={goBack}>
        probe: go back
      </button>
    </div>
  );
}

// The fixture tree with app_db switched to manual-commit mode (drives the Commit/Rollback toolbar).
export function withManualCommit(nodes: TreeNode[] = fixtureTree): TreeNode[] {
  return nodes.map((node) => {
    if (node.kind === "folder") {
      return { ...node, children: withManualCommit(node.children) };
    }
    return node.kind === "database" && node.id === "db-app"
      ? { ...node, manualCommit: true }
      : node;
  });
}

export type AppOptions = {
  openTabIds?: string[];
  activeTabId?: string;
  expandedIds?: string[];
  connectedIds?: string[];
  tree?: TreeNode[];
  config?: ConnectionConfig;
};

export function renderApp(options: AppOptions = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const store = createInMemorySettingsStore({
    ...DEFAULT_SETTINGS,
    theme: { ...DEFAULT_SETTINGS.theme, mode: "light" },
  });
  const connectedIds = options.connectedIds ?? ["db-app"];
  return render(
    <QueryClientProvider client={queryClient}>
      <SettingsProvider store={store}>
        <ThemeProvider>
          <WorkspaceProvider
            tree={options.tree ?? fixtureTree}
            initialOpenTabIds={options.openTabIds}
            initialActiveTabId={options.activeTabId}
            initialExpandedIds={
              options.expandedIds ?? ["folder-prod", "folder-team"]
            }
            initialConnections={connectedIds.map((id) => [
              id,
              options.config ?? APP_DB_CONFIG,
            ])}
            initialConnectionStatus={connectedIds.map((id) => [
              id,
              "connected",
            ])}
            onTreeChange={() => {}}
          >
            <WorkspaceLayout />
            <NavProbe />
          </WorkspaceProvider>
        </ThemeProvider>
      </SettingsProvider>
    </QueryClientProvider>,
  );
}

export async function waitForShell() {
  await screen.findByRole("tree", { name: /navigator/i });
}
