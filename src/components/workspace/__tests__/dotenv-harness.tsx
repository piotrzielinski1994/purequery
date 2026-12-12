import { createNoopFolderPicker } from "@pziel/pureui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { WorkspaceLoader } from "@/components/workspace/workspace-loader";
import { createInMemorySettingsStore } from "@/lib/settings/in-memory-store";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings/settings";
import { SettingsProvider } from "@/lib/settings/settings-context";
import { ThemeProvider } from "@/lib/theme/theme-context";
import { type FileMap, MANIFEST } from "@/lib/workspace/disk-format";
import type { WorkspaceFs } from "@/lib/workspace/fs";
import { createInMemoryWorkspaceFs } from "@/lib/workspace/in-memory-fs";

// Full-app harness for the .env feature: the real WorkspaceLoader reading an in-memory workspace
// folder (manifest + *.db.json + folder.json + .env files), so a test observes what reaches the
// mocked `@/lib/tauri` boundary and what lands in the workspace files. Each test file declares its
// own vi.mock for `@/lib/tauri`, `sonner` and the log facade.

export const WS = "/ws/dotenv";

export function dbJson(fields: Record<string, unknown>): string {
  return JSON.stringify({
    order: 0,
    engine: "postgres",
    host: "localhost",
    port: 5432,
    database: "app",
    user: "app_user",
    password: "pw",
    ...fields,
  });
}

export function folderJson(id: string, name: string, order = 0): string {
  return JSON.stringify({ id, name, order });
}

export type HarnessOptions = {
  files?: FileMap;
  settings?: Partial<Settings>;
  noWorkspace?: boolean;
  wrapFs?: (fs: WorkspaceFs) => WorkspaceFs;
};

export function renderWorkspace(options: HarnessOptions = {}) {
  const workspaces: Record<string, FileMap> = {
    [WS]: {
      [MANIFEST]: JSON.stringify({ schemaVersion: 1, name: "Workspace" }),
      ...options.files,
    },
  };
  const store = createInMemorySettingsStore({
    ...DEFAULT_SETTINGS,
    theme: { ...DEFAULT_SETTINGS.theme, mode: "light" },
    workspacePath: options.noWorkspace ? undefined : WS,
    ...options.settings,
  });
  const memoryFs = createInMemoryWorkspaceFs(workspaces);
  const fs = options.wrapFs ? options.wrapFs(memoryFs) : memoryFs;
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <SettingsProvider store={store}>
        <ThemeProvider>
          <WorkspaceLoader fs={fs} picker={createNoopFolderPicker()} />
        </ThemeProvider>
      </SettingsProvider>
    </QueryClientProvider>,
  );
  return { ...view, workspaces, store };
}

export function workspaceFiles(workspaces: Record<string, FileMap>): FileMap {
  return workspaces[WS] ?? {};
}

export async function findRow(name: string) {
  return screen.findByRole("treeitem", { name });
}

export function menuItem(name: RegExp | string) {
  return screen.getByRole("menuitem", { name });
}
