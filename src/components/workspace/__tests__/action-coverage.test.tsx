import { formatForDisplay } from "@tanstack/react-hotkeys";
import { save } from "@tauri-apps/plugin-dialog";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  type AppOptions,
  renderApp,
  waitForShell,
  withManualCommit,
} from "@/components/workspace/__tests__/action-logging-harness";
import { __resetInFlightConnects } from "@/components/workspace/use-connection";
import {
  SHORTCUT_ACTIONS,
  type ShortcutActionId,
} from "@/lib/shortcuts/registry";
import {
  applyRowMutations,
  cancelQuery,
  disconnectDatabase,
  estimateBackupRows,
  executeSql,
  fetchTable,
  rollbackTransaction,
  transactionState,
} from "@/lib/tauri";
import { USERS_ROWS } from "@/test/tauri-mock";

// Every user action has a palette command AND a rebindable shortcut that run the same function.
// Each test drives one action from the palette (asserting the hint shows its default binding) or
// from its default hotkey, against the full app.

vi.setConfig({ testTimeout: 20_000 });

vi.mock("@/lib/logging/log", async () =>
  (await import("@/test/log-capture")).createLogModuleMock(),
);

vi.mock("@/lib/tauri", async () =>
  (await import("@/test/tauri-mock")).createTauriMock(),
);

vi.mock("@tauri-apps/plugin-dialog", () => ({
  save: vi.fn(() => Promise.resolve(null)),
}));

vi.mock("@tauri-apps/plugin-fs", () => ({
  writeTextFile: vi.fn(() => Promise.resolve()),
}));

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

function defaultHint(id: ShortcutActionId): string {
  const action = SHORTCUT_ACTIONS.find((candidate) => candidate.id === id);
  if (!action) {
    throw new Error(`no shortcut action ${id}`);
  }
  return formatForDisplay(action.defaultHotkey);
}

// Opens the palette, reads the command's shortcut hint, then runs the command.
async function runFromPalette(user: User, name: string) {
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  const dialog = await screen.findByRole("dialog");
  const label = await within(dialog).findByText(name);
  const item = label.closest("[data-slot='command-item']") as HTMLElement;
  const hint =
    within(item).queryByText(
      (_, node) => node?.getAttribute("data-slot") === "command-shortcut",
    )?.textContent ?? null;
  await user.click(label);
  return hint;
}

async function renderTable(options: AppOptions = {}) {
  renderApp({
    openTabIds: ["db-app", "tbl-users"],
    activeTabId: "tbl-users",
    ...options,
  });
  await waitForShell();
  await screen.findByText("Ada");
}

async function renderSqlTab() {
  renderApp({ openTabIds: ["db-app"], activeTabId: "db-app" });
  await waitForShell();
  await screen.findByRole("tablist", { name: "Saved scripts" });
}

function changesTab() {
  return screen.getByRole("tab", { name: /^Changes/ });
}

async function selectAda(user: User) {
  await user.click(screen.getByText("Ada"));
}

beforeEach(() => {
  vi.clearAllMocks();
  __resetInFlightConnects();
  vi.mocked(fetchTable).mockResolvedValue(USERS_ROWS);
  vi.mocked(executeSql).mockResolvedValue([]);
  vi.mocked(transactionState).mockResolvedValue(false);
});

describe("table actions", () => {
  it("should add a draft row from the palette", async () => {
    const user = userEvent.setup();
    await renderTable();

    const hint = await runFromPalette(user, "Add row");

    expect(hint).toBe(defaultHint("add-row"));
    await waitFor(() => expect(changesTab()).toHaveTextContent("Changes (1)"));
  });

  it("should add a draft row on the add-row hotkey", async () => {
    await renderTable();

    fireEvent.keyDown(window, { key: "i", ctrlKey: true });

    await waitFor(() => expect(changesTab()).toHaveTextContent("Changes (1)"));
  });

  it("should clone the selected row from the palette", async () => {
    const user = userEvent.setup();
    await renderTable();
    await selectAda(user);

    const hint = await runFromPalette(user, "Clone selected rows");

    expect(hint).toBe(defaultHint("clone-rows"));
    await waitFor(() => expect(changesTab()).toHaveTextContent("Changes (1)"));
  });

  it("should stage then undo a delete of the selected row from the palette", async () => {
    const user = userEvent.setup();
    await renderTable();
    await selectAda(user);

    expect(await runFromPalette(user, "Delete selected rows")).toBe(
      defaultHint("delete-rows"),
    );
    await waitFor(() => expect(changesTab()).toHaveTextContent("Changes (1)"));
    // Staging re-derives the grid rows, which resets the positional selection: re-select first.
    await selectAda(user);

    expect(await runFromPalette(user, "Undo delete of selected rows")).toBe(
      defaultHint("undelete-rows"),
    );
    await waitFor(() => expect(changesTab()).toHaveTextContent(/^Changes$/));
  });

  it.each([
    ["Copy selected rows as CSV", "copy-rows-csv", "Ada"],
    ["Copy selected rows as JSON", "copy-rows-json", '"name": "Ada"'],
    ["Copy selected rows as SQL", "copy-rows-sql", "INSERT INTO"],
  ] as const)("should run %s from the palette", async (name, id, expected) => {
    const user = userEvent.setup();
    await renderTable();
    await selectAda(user);

    const hint = await runFromPalette(user, name);

    expect(hint).toBe(defaultHint(id));
    await waitFor(async () =>
      expect(await navigator.clipboard.readText()).toContain(expected),
    );
  });

  it.each([
    ["Export selected rows as CSV", "export-rows-csv", "csv"],
    ["Export selected rows as JSON", "export-rows-json", "json"],
  ] as const)("should run %s from the palette", async (name, id, extension) => {
    const user = userEvent.setup();
    await renderTable();
    await selectAda(user);

    const hint = await runFromPalette(user, name);

    expect(hint).toBe(defaultHint(id));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(vi.mocked(save).mock.calls[0][0]?.defaultPath).toMatch(
      new RegExp(`\\.${extension}$`),
    );
  });

  it("should load the next page from the palette", async () => {
    const fullPage = {
      ...USERS_ROWS,
      rows: Array.from({ length: 200 }, (_, index) => [
        String(index + 1),
        index === 0 ? "Ada" : `user ${index}`,
      ]),
    };
    vi.mocked(fetchTable).mockResolvedValue(fullPage);
    const user = userEvent.setup();
    await renderTable();

    const hint = await runFromPalette(user, "Load more rows");

    expect(hint).toBe(defaultHint("load-more-rows"));
    await waitFor(() =>
      expect(vi.mocked(fetchTable).mock.calls.at(-1)?.[2]).toMatchObject({
        offset: 200,
      }),
    );
  });

  it("should save the table's pending edits from the palette", async () => {
    const user = userEvent.setup();
    await renderTable();
    fireEvent.keyDown(window, { key: "i", ctrlKey: true });
    await waitFor(() => expect(changesTab()).toHaveTextContent("Changes (1)"));

    const hint = await runFromPalette(user, "Save table changes");

    expect(hint).toBe(defaultHint("save-table-changes"));
    await waitFor(() => expect(applyRowMutations).toHaveBeenCalledTimes(1));
  });

  it("should discard the table's pending edits from the palette", async () => {
    const user = userEvent.setup();
    await renderTable();
    fireEvent.keyDown(window, { key: "i", ctrlKey: true });
    await waitFor(() => expect(changesTab()).toHaveTextContent("Changes (1)"));

    const hint = await runFromPalette(user, "Discard table changes");

    expect(hint).toBe(defaultHint("discard-table-changes"));
    await waitFor(() => expect(changesTab()).toHaveTextContent(/^Changes$/));
  });

  it("should refresh the table from the palette", async () => {
    const user = userEvent.setup();
    await renderTable();
    const before = vi.mocked(fetchTable).mock.calls.length;

    const hint = await runFromPalette(user, "Refresh table");

    expect(hint).toBe(defaultHint("refresh-table"));
    await waitFor(() =>
      expect(vi.mocked(fetchTable).mock.calls.length).toBeGreaterThan(before),
    );
  });

  it("should toggle the record view from the palette", async () => {
    const user = userEvent.setup();
    await renderTable();

    const hint = await runFromPalette(user, "Toggle record view");

    expect(hint).toBe(defaultHint("toggle-record-view"));
    expect(
      await screen.findByRole("list", { name: "Record" }),
    ).toBeInTheDocument();
  });

  it("should open the mock data generator on its hotkey", async () => {
    await renderTable();

    fireEvent.keyDown(window, { key: "g", ctrlKey: true });

    expect(await screen.findByLabelText("Mock data")).toBeInTheDocument();
  });

  it("should open the document editor for the selected Mongo row from the palette", async () => {
    const user = userEvent.setup();
    await renderTable({
      config: {
        engine: "mongodb",
        host: "localhost",
        port: 27017,
        database: "app",
        user: "",
        password: "",
      },
    });
    await selectAda(user);

    const hint = await runFromPalette(user, "Edit selected document");

    expect(hint).toBe(defaultHint("edit-document"));
    expect(await screen.findByText("Edit document")).toBeInTheDocument();
  });
});

describe("tree actions", () => {
  async function selectAppDb(user: User) {
    renderApp({ openTabIds: ["db-app"], activeTabId: "db-app" });
    await waitForShell();
    await user.click(screen.getByRole("treeitem", { name: /app_db/ }));
  }

  it("should start renaming the selected database from the palette", async () => {
    const user = userEvent.setup();
    await selectAppDb(user);

    const hint = await runFromPalette(user, "Rename selected");

    expect(hint).toBe(defaultHint("rename-node"));
    expect(
      await screen.findByRole("textbox", { name: "Rename" }),
    ).toBeInTheDocument();
  });

  it("should start renaming the selected database on F2", async () => {
    const user = userEvent.setup();
    await selectAppDb(user);

    fireEvent.keyDown(window, { key: "F2" });

    expect(
      await screen.findByRole("textbox", { name: "Rename" }),
    ).toBeInTheDocument();
  });

  it("should disconnect the selected database from the palette", async () => {
    const user = userEvent.setup();
    await selectAppDb(user);

    const hint = await runFromPalette(user, "Connect / disconnect database");

    expect(hint).toBe(defaultHint("toggle-connection"));
    await waitFor(() =>
      expect(disconnectDatabase).toHaveBeenCalledWith("db-app"),
    );
  });

  it("should disconnect the selected database on its hotkey", async () => {
    const user = userEvent.setup();
    await selectAppDb(user);

    fireEvent.keyDown(window, { key: "O", ctrlKey: true, shiftKey: true });

    await waitFor(() =>
      expect(disconnectDatabase).toHaveBeenCalledWith("db-app"),
    );
  });

  it("should back up the selected database from the palette", async () => {
    const user = userEvent.setup();
    await selectAppDb(user);

    const hint = await runFromPalette(user, "Backup database");

    expect(hint).toBe(defaultHint("backup-database"));
    await waitFor(() => expect(estimateBackupRows).toHaveBeenCalledTimes(1));
  });

  it("should ask to delete the selected database from the palette", async () => {
    const user = userEvent.setup();
    await selectAppDb(user);

    const hint = await runFromPalette(user, "Delete selected");

    expect(hint).toBe(defaultHint("delete-nodes"));
    expect(await screen.findByText('Delete "app_db"?')).toBeInTheDocument();
  });

  it("should open the selected folder's .env editor from the palette", async () => {
    const user = userEvent.setup();
    renderApp({ openTabIds: ["db-app"], activeTabId: "db-app" });
    await waitForShell();
    await user.click(screen.getByRole("treeitem", { name: /prod/ }));

    const hint = await runFromPalette(user, "Edit folder .env");

    expect(hint).toBe(defaultHint("edit-folder-env"));
    expect(
      await screen.findByRole("tab", { name: "prod" }),
    ).toBeInTheDocument();
  });
});

describe("query actions", () => {
  it("should run the query from the palette", async () => {
    const user = userEvent.setup();
    await renderSqlTab();

    const hint = await runFromPalette(user, "Run query");

    expect(hint).toBe(defaultHint("run-query"));
    await waitFor(() => expect(executeSql).toHaveBeenCalledTimes(1));
  });

  it("should cancel the running query from the palette and on its hotkey", async () => {
    vi.mocked(executeSql).mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    await renderSqlTab();
    await runFromPalette(user, "Run query");
    await waitFor(() => expect(executeSql).toHaveBeenCalledTimes(1));

    const hint = await runFromPalette(user, "Cancel query");
    fireEvent.keyDown(window, { key: ".", ctrlKey: true });

    expect(hint).toBe(defaultHint("cancel-query"));
    await waitFor(() => expect(cancelQuery).toHaveBeenCalledTimes(2));
  });

  it("should create a new script from the palette", async () => {
    const user = userEvent.setup();
    await renderSqlTab();

    const hint = await runFromPalette(user, "New script");

    expect(hint).toBe(defaultHint("new-script"));
    const strip = screen.getByRole("tablist", { name: "Saved scripts" });
    expect(
      await within(strip).findByRole("tab", { name: "untitled" }),
    ).toBeInTheDocument();
  });

  it("should create a new script on its hotkey", async () => {
    await renderSqlTab();

    fireEvent.keyDown(window, { key: "t", ctrlKey: true });

    const strip = screen.getByRole("tablist", { name: "Saved scripts" });
    expect(
      await within(strip).findByRole("tab", { name: "untitled" }),
    ).toBeInTheDocument();
  });

  it("should save the active script from the palette", async () => {
    const { toast } = await import("sonner");
    const user = userEvent.setup();
    await renderSqlTab();

    const hint = await runFromPalette(user, "Save script");

    expect(hint).toBe(defaultHint("save-script"));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Saved script "active_users_script"',
      ),
    );
  });

  it("should delete the active script from the palette", async () => {
    const user = userEvent.setup();
    await renderSqlTab();
    const strip = screen.getByRole("tablist", { name: "Saved scripts" });
    expect(
      within(strip).getByRole("tab", { name: "active_users_script" }),
    ).toBeInTheDocument();

    const hint = await runFromPalette(user, "Delete script");

    expect(hint).toBe(defaultHint("delete-script"));
    await waitFor(() =>
      expect(
        within(strip).queryByRole("tab", { name: "active_users_script" }),
      ).toBeNull(),
    );
  });

  it("should roll back the open transaction from the palette", async () => {
    vi.mocked(transactionState).mockResolvedValue(true);
    const manualCommitTree = withManualCommit();
    const user = userEvent.setup();
    renderApp({
      openTabIds: ["db-app"],
      activeTabId: "db-app",
      tree: manualCommitTree,
    });
    await waitForShell();
    await screen.findByRole("button", { name: "Rollback" });

    const hint = await runFromPalette(user, "Rollback transaction");

    expect(hint).toBe(defaultHint("rollback-transaction"));
    await waitFor(() =>
      expect(rollbackTransaction).toHaveBeenCalledWith("db-app"),
    );
  });
});

describe("transaction hotkeys", () => {
  it("should open the commit review on the commit hotkey", async () => {
    vi.mocked(transactionState).mockResolvedValue(true);
    const manualCommitTree = withManualCommit();
    renderApp({
      openTabIds: ["db-app"],
      activeTabId: "db-app",
      tree: manualCommitTree,
    });
    await waitForShell();
    await screen.findByRole("button", { name: "Rollback" });

    fireEvent.keyDown(window, { key: "Enter", ctrlKey: true, shiftKey: true });

    expect(await screen.findByText("Commit transaction")).toBeInTheDocument();
  });
});

describe("tab and console actions", () => {
  it("should close every tab on the close-all hotkey", async () => {
    renderApp({ openTabIds: ["db-app", "db-admin"], activeTabId: "db-app" });
    await waitForShell();

    fireEvent.keyDown(window, { key: "W", ctrlKey: true, shiftKey: true });

    await waitFor(() =>
      expect(
        within(
          screen.getByRole("tablist", { name: "Open tabs" }),
        ).queryAllByRole("tab"),
      ).toHaveLength(0),
    );
  });

  it("should clear the active console tab from the palette", async () => {
    const user = userEvent.setup();
    await renderTable();
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: /^History/ })).toHaveTextContent(
        /History \(\d+\)/,
      ),
    );

    const hint = await runFromPalette(user, "Clear console tab");

    expect(hint).toBe(defaultHint("clear-console"));
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: /^History/ })).toHaveTextContent(
        /^History$/,
      ),
    );
  });
});
