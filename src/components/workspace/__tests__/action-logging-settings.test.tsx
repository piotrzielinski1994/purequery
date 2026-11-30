import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureTree } from "@/components/workspace/__tests__/fixtures";
import {
  useChrome,
  useWorkspace,
  WorkspaceProvider,
} from "@/components/workspace/workspace-context";
import { createInMemorySettingsStore } from "@/lib/settings/in-memory-store";
import { DEFAULT_SETTINGS } from "@/lib/settings/settings";
import { SettingsProvider, useSettings } from "@/lib/settings/settings-context";
import {
  clearLogLines,
  expectAreaPrefixed,
  linesMatching,
} from "@/test/log-capture";

vi.mock("@/lib/logging/log", async () =>
  (await import("@/test/log-capture")).createLogModuleMock(),
);

vi.mock("@/lib/tauri", () => ({
  connectDatabase: vi.fn(),
  fetchSchema: vi.fn(() => Promise.resolve([])),
  cancelConnect: vi.fn(),
  disconnectDatabase: vi.fn(),
}));

vi.mock("sonner", () => ({
  Toaster: () => null,
  toast: { success: vi.fn(), error: vi.fn() },
}));

// Drives the shared settings/layout action functions every trigger (settings page, shortcut,
// palette) ends in.
function SettingsProbe() {
  const { saveThemeMode, replaceShortcut } = useSettings();
  const { setDatabaseManualCommit } = useWorkspace();
  const { toggleConsole } = useChrome();
  return (
    <div>
      <button type="button" onClick={() => saveThemeMode("dark")}>
        theme dark
      </button>
      <button
        type="button"
        onClick={() => replaceShortcut("run-query", "Mod+Enter", "Mod+R")}
      >
        rebind run-query
      </button>
      <button
        type="button"
        onClick={() => setDatabaseManualCommit("db-admin", true)}
      >
        manual commit on
      </button>
      <button type="button" onClick={toggleConsole}>
        toggle console
      </button>
    </div>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  clearLogLines();
});

afterEach(() => {
  expectAreaPrefixed();
});

describe("settings and layout action logging", () => {
  // AC-019, TC-022 - behavior: theme change, shortcut rebind, manualCommit toggle and console toggle
  // write one info line each; the rebind line names the action id and the new combo.
  it("should write one line per settings or layout action and name the action and combo on a rebind", async () => {
    const user = userEvent.setup();
    const store = createInMemorySettingsStore({
      ...DEFAULT_SETTINGS,
      theme: { ...DEFAULT_SETTINGS.theme, mode: "light" },
    });
    render(
      <SettingsProvider store={store}>
        <WorkspaceProvider tree={fixtureTree} onTreeChange={vi.fn()}>
          <SettingsProbe />
        </WorkspaceProvider>
      </SettingsProvider>,
    );
    await screen.findByRole("button", { name: "theme dark" });

    await user.click(screen.getByRole("button", { name: "theme dark" }));
    await user.click(screen.getByRole("button", { name: "rebind run-query" }));
    await user.click(screen.getByRole("button", { name: "manual commit on" }));
    await user.click(screen.getByRole("button", { name: "toggle console" }));

    await waitFor(() =>
      expect(
        linesMatching(/^layout: console visible=false\b/, "info"),
      ).toHaveLength(1),
    );
    expect(linesMatching(/^settings: theme mode=dark\b/, "info")).toHaveLength(
      1,
    );
    expect(
      linesMatching(
        /^shortcuts: rebind action=run-query combo=Mod\+R\b/i,
        "info",
      ),
    ).toHaveLength(1);
    expect(
      linesMatching(
        /^settings: manual_commit database_id=db-admin value=true\b/,
        "info",
      ),
    ).toHaveLength(1);
  });
});
