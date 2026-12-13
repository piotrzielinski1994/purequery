import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  renderApp,
  waitForShell,
} from "@/components/workspace/__tests__/action-logging-harness";
import {
  PALETTE_COMMANDS,
  type PaletteCommandId,
} from "@/components/workspace/command-registry";
import { __resetInFlightConnects } from "@/components/workspace/use-connection";
import {
  clearLogLines,
  expectAreaPrefixed,
  linesMatching,
} from "@/test/log-capture";

vi.setConfig({ testTimeout: 20_000 });

vi.mock("@/lib/logging/log", async () =>
  (await import("@/test/log-capture")).createLogModuleMock(),
);

vi.mock("@/lib/tauri", async () =>
  (await import("@/test/tauri-mock")).createTauriMock(),
);

vi.mock("sonner", () => ({
  Toaster: () => null,
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    message: vi.fn(),
    dismiss: vi.fn(),
  }),
}));

type User = ReturnType<typeof userEvent.setup>;

function openPalette() {
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  return screen.findByRole("dialog");
}

// Each command is only listed while its `when` gate holds, so each id runs from a state that lists
// it: a live table active with three tabs and a back-history (most commands), that state after one
// Back (nav-forward), or a database SQL tab (the split-layout toggle).
async function reachTableWithHistory(user: User) {
  renderApp({ openTabIds: ["db-app", "tbl-users"], activeTabId: "tbl-users" });
  await waitForShell();
  await screen.findByText("Ada");
  await user.click(
    screen.getByRole("button", { name: "probe: navigate to orders" }),
  );
  await waitFor(() =>
    expect(screen.getByRole("tab", { name: "orders" })).toHaveAttribute(
      "aria-selected",
      "true",
    ),
  );
}

async function reachState(id: PaletteCommandId, user: User) {
  if (id === "collapse-folder" || id === "expand-folder") {
    renderApp({ openTabIds: ["db-app"], activeTabId: "db-app" });
    await waitForShell();
    await user.click(screen.getByRole("treeitem", { name: /app_db/ }));
    return;
  }
  if (id === "toggle-split-orientation") {
    renderApp({ openTabIds: ["db-app"], activeTabId: "db-app" });
    await waitForShell();
    return;
  }
  if (id.startsWith("focus-pane-") || id === "close-pane") {
    renderApp({ openTabIds: ["db-app"], activeTabId: "db-app" });
    await waitForShell();
    fireEvent.keyDown(window, {
      key: "\\",
      code: "Backslash",
      ctrlKey: true,
      altKey: true,
    });
    await waitFor(() =>
      expect(screen.getAllByRole("region", { name: "Pane" })).toHaveLength(2),
    );
    return;
  }
  await reachTableWithHistory(user);
  if (id === "nav-forward") {
    await user.click(screen.getByRole("button", { name: "probe: go back" }));
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "users" })).toHaveAttribute(
        "aria-selected",
        "true",
      ),
    );
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  __resetInFlightConnects();
  clearLogLines();
});

afterEach(() => {
  expectAreaPrefixed();
});

const LOGGED_SAMPLE = [
  "quick-open",
  "split-pane-right",
  "open-find",
  "panel-shrink",
];

describe("palette command logging", () => {
  // AC-013, TC-014 - behavior: running any of the 22 palette commands writes exactly one info line
  // naming that command.
  it.each(
    PALETTE_COMMANDS.filter((def) => LOGGED_SAMPLE.includes(def.id)).map(
      (def) => [def.id, def.name] as const,
    ),
  )(
    "should write one info line naming the command if %s runs from the palette",
    async (id, name) => {
      const user = userEvent.setup();
      await reachState(id, user);
      const dialog = await openPalette();
      clearLogLines();

      await user.click(within(dialog).getByText(name));

      await waitFor(() =>
        expect(
          linesMatching(new RegExp(`^palette: run command=${id}$`), "info"),
        ).toHaveLength(1),
      );
    },
  );
});

describe("one line per action across triggers", () => {
  // AC-014, TC-015 - behavior: closing a tab via the shortcut, the palette and the tab context menu
  // writes exactly one tab-close line per close (three in total), never a doubled line.
  it("should write exactly one tab close line per close if a tab is closed via shortcut, palette and context menu", async () => {
    const user = userEvent.setup();
    renderApp({
      openTabIds: ["db-app", "db-admin", "db-scratch", "tbl-users"],
      activeTabId: "db-scratch",
    });
    await waitForShell();
    clearLogLines();

    fireEvent.keyDown(window, { key: "w", ctrlKey: true });
    await waitFor(() =>
      expect(screen.queryByRole("tab", { name: "scratch_db" })).toBeNull(),
    );

    const dialog = await openPalette();
    await user.click(within(dialog).getByText("Close tab"));
    await waitFor(() =>
      expect(
        screen.getAllByRole("tab", { name: /^(app_db|admin_db|users)$/ }),
      ).toHaveLength(2),
    );

    const [remaining] = screen.getAllByRole("tab", {
      name: /^(app_db|admin_db|users)$/,
    });
    fireEvent.contextMenu(remaining);
    await user.click(await screen.findByRole("menuitem", { name: /^close$/i }));
    await waitFor(() =>
      expect(
        screen.getAllByRole("tab", { name: /^(app_db|admin_db|users)$/ }),
      ).toHaveLength(1),
    );

    const closeLines = linesMatching(/^tab: close node_id=\S+/);
    expect(closeLines).toHaveLength(3);
    expect(new Set(closeLines.map((line) => line.message)).size).toBe(3);
  });
});
