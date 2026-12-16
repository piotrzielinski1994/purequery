import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  renderApp,
  waitForShell,
  withManualCommit,
} from "@/components/workspace/__tests__/action-logging-harness";
import { __resetInFlightConnects } from "@/components/workspace/use-connection";
import { WorkspaceLoader } from "@/components/workspace/workspace-loader";
import { createInMemorySettingsStore } from "@/lib/settings/in-memory-store";
import { DEFAULT_SETTINGS } from "@/lib/settings/settings";
import { SettingsProvider } from "@/lib/settings/settings-context";
import {
  SHORTCUT_ACTIONS,
  type ShortcutActionId,
} from "@/lib/shortcuts/registry";
import { executeSql, fetchTable, transactionState } from "@/lib/tauri";
import { createInMemoryWorkspaceFs } from "@/lib/workspace/in-memory-fs";
import {
  clearLogLines,
  expectAreaPrefixed,
  linesMatching,
} from "@/test/log-capture";
import { QueryWrapper } from "@/test/query-wrapper";
import { USERS_ROWS } from "@/test/tauri-mock";

vi.mock("@/lib/logging/log", async () =>
  (await import("@/test/log-capture")).createLogModuleMock(),
);

vi.mock("@/lib/tauri", async () =>
  (await import("@/test/tauri-mock")).createTauriMock(),
);

vi.mock("@tauri-apps/plugin-dialog", () => ({
  save: vi.fn(() => Promise.resolve(null)),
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

// react-resizable-panels measures via offsetWidth/offsetHeight (0 in jsdom); a real size makes the
// panel-resize actions functional (same technique as panel-resize-actions.test.tsx).
let sizeDescriptors: Array<[string, PropertyDescriptor | undefined]> = [];

// CodeMirror's hover plugin measures text ranges, which jsdom does not implement.
if (!Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
}
if (!Range.prototype.getBoundingClientRect) {
  Range.prototype.getBoundingClientRect = () => new DOMRect();
}

beforeEach(() => {
  vi.clearAllMocks();
  __resetInFlightConnects();
  clearLogLines();
  sizeDescriptors = ["offsetWidth", "offsetHeight"].map((prop) => [
    prop,
    Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop),
  ]);
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get: () => 1000,
  });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get: () => 500,
  });
});

afterEach(() => {
  for (const [prop, descriptor] of sizeDescriptors) {
    if (descriptor) {
      Object.defineProperty(HTMLElement.prototype, prop, descriptor);
    }
  }
  expectAreaPrefixed();
  document.documentElement.classList.remove("dark");
});

// --- scenes: the app state each shortcut scope needs ----------------------------------------------

// A live table (users) active next to its database tab.
async function tableScene() {
  renderApp({ openTabIds: ["db-app", "tbl-users"], activeTabId: "tbl-users" });
  await waitForShell();
  await screen.findByText("Ada");
}

// The table scene plus a back-history entry (users -> orders).
async function historyScene(user: User) {
  await tableScene();
  await user.click(
    screen.getByRole("button", { name: "probe: navigate to orders" }),
  );
  await waitFor(() =>
    expect(tab("orders")).toHaveAttribute("aria-selected", "true"),
  );
}

// app_db's SQL tab active (the split view with a live editor).
async function sqlScene() {
  renderApp({ openTabIds: ["db-app"], activeTabId: "db-app" });
  await waitForShell();
  await waitFor(() => expect(editorContent()).not.toBeNull());
}

// The table scene with users' first row (Ada) selected.
async function selectedRowScene(user: User) {
  await tableScene();
  await user.click(gridRow("Ada"));
}

// The table scene with one draft row staged.
async function draftRowScene() {
  await tableScene();
  press({ key: "i", ctrlKey: true });
  await waitFor(() =>
    expect(screen.getByRole("tab", { name: /^Changes/ })).toHaveTextContent(
      "Changes (1)",
    ),
  );
}

// app_db in manual-commit mode with an open transaction (the Commit/Rollback toolbar shows).
async function transactionScene() {
  vi.mocked(transactionState).mockResolvedValueOnce(true);
  renderApp({
    openTabIds: ["db-app"],
    activeTabId: "db-app",
    tree: withManualCommit(),
  });
  await waitForShell();
  await screen.findByRole("button", { name: "Rollback" });
}

// The sidebar with prod > team expanded, staging collapsed, no open tab.
async function treeScene() {
  renderApp({ expandedIds: ["folder-prod", "folder-team"] });
  await waitForShell();
}

const tab = (name: string) => screen.getByRole("tab", { name });
const pick = vi.fn(() => Promise.resolve<string | null>(null));

function treeOrder(): string[] {
  return screen
    .getAllByRole("treeitem")
    .map((el) => el.getAttribute("aria-label") ?? el.textContent ?? "");
}

const isBefore = (first: string, second: string) =>
  treeOrder().indexOf(first) < treeOrder().indexOf(second);
const row = (name: string) => screen.getByRole("treeitem", { name });
const gridRow = (text: string) =>
  screen.getByText(text).closest("tr") as HTMLElement;

function editorContent(): HTMLElement | null {
  return document.querySelector<HTMLElement>("#content .cm-content");
}

// In the full layout a pointer click does not leave DOM focus inside the grid/editor under jsdom
// (the resizable-panel handles take it), so the scope's focus is set explicitly before the keys.
function focusGrid() {
  const container = screen
    .getByRole("table")
    .closest<HTMLElement>('div[tabindex="-1"]');
  container?.focus();
}

function focusEditor() {
  editorContent()?.focus();
}

function press(init: KeyboardEventInit & { key: string }) {
  fireEvent.keyDown(document.activeElement ?? document.body, init);
}

async function focusRowAndType(user: User, name: string, keys: string) {
  row(name).focus();
  await user.keyboard(keys);
}

const paneKey = (key: string) => ({ key, ctrlKey: true, altKey: true });
const SPLIT_RIGHT = { ...paneKey("\\"), code: "Backslash" };
const SPLIT_DOWN = { ...paneKey("|"), code: "Backslash", shiftKey: true };
const panes = () => screen.getAllByRole("region", { name: "Pane" });

// A table scene split in two, waiting until the deferred DOM focus has landed in the new pane, so
// a later focus move is not undone by it.
async function splitScene(split: KeyboardEventInit & { key: string }) {
  await tableScene();
  press(split);
  await waitFor(() => expect(panes()).toHaveLength(2));
  await waitFor(() =>
    expect(panes()[1].contains(document.activeElement)).toBe(true),
  );
}

type Case = {
  id: ShortcutActionId;
  arrange: (user: User) => Promise<void>;
  fire: (user: User) => unknown;
  line: RegExp;
  // An observable effect of the action itself, checked first so a red test fails on the missing
  // log line - not on a shortcut that never fired.
  effect?: () => void;
};

const CASES: Case[] = [
  {
    id: "open-command-palette",
    arrange: tableScene,
    fire: () => press({ key: "k", ctrlKey: true }),
    line: /^palette: open\b/,
    effect: () => expect(screen.getByRole("dialog")).toBeInTheDocument(),
  },
  {
    id: "open-quick-open",
    arrange: tableScene,
    fire: () => press({ key: "p", ctrlKey: true }),
    line: /^palette: quick open\b/,
    effect: () => expect(screen.getByRole("dialog")).toBeInTheDocument(),
  },
  {
    id: "open-workspace",
    arrange: async () => {
      render(
        <QueryWrapper>
          <SettingsProvider
            store={createInMemorySettingsStore({ ...DEFAULT_SETTINGS })}
          >
            <WorkspaceLoader
              fs={createInMemoryWorkspaceFs({})}
              picker={{ pick }}
            />
          </SettingsProvider>
        </QueryWrapper>,
      );
      await screen.findByRole("button", { name: /open workspace folder/i });
    },
    fire: () => press({ key: "o", ctrlKey: true }),
    line: /^workspace: open folder (picked|cancelled)\b/,
    effect: () => expect(pick).toHaveBeenCalledTimes(1),
  },
  {
    id: "new-database",
    arrange: tableScene,
    fire: () => press({ key: "n", ctrlKey: true }),
    line: /^tree: add database database_id=\S+/,
  },
  {
    id: "new-folder",
    arrange: tableScene,
    fire: async (user) => {
      press({ key: "n", ctrlKey: true, shiftKey: true });
      const dialog = await screen.findByRole("dialog");
      await user.type(within(dialog).getByLabelText(/^name$/i), "logs{Enter}");
    },
    line: /^tree: add folder folder_id=\S+/,
    effect: () => expect(row("logs")).toBeInTheDocument(),
  },
  {
    id: "toggle-sidebar",
    arrange: tableScene,
    fire: () => press({ key: "b", ctrlKey: true }),
    line: /^layout: sidebar visible=false\b/,
    effect: () =>
      expect(screen.queryByRole("tree", { name: /navigator/i })).toBeNull(),
  },
  {
    id: "toggle-console",
    arrange: tableScene,
    fire: () => press({ key: "j", ctrlKey: true }),
    line: /^layout: console visible=false\b/,
    effect: () =>
      expect(screen.queryByRole("region", { name: /console/i })).toBeNull(),
  },
  {
    id: "collapse-all-folders",
    arrange: treeScene,
    fire: () =>
      press({ key: "{", code: "BracketLeft", ctrlKey: true, shiftKey: true }),
    line: /^tree: collapse all\b/,
  },
  {
    id: "expand-all-folders",
    arrange: treeScene,
    fire: () =>
      press({ key: "}", code: "BracketRight", ctrlKey: true, shiftKey: true }),
    line: /^tree: expand all folders\b/,
  },
  {
    id: "collapse-folder",
    arrange: treeScene,
    fire: (user) => focusRowAndType(user, "staging", "{Control>}-{/Control}"),
    line: /^tree: collapse selected count=\d+/,
  },
  {
    id: "expand-folder",
    arrange: treeScene,
    fire: (user) => focusRowAndType(user, "staging", "{Control>}={/Control}"),
    line: /^tree: expand selected count=\d+/,
  },
  {
    id: "panel-expand",
    arrange: treeScene,
    fire: (user) =>
      focusRowAndType(user, "prod", "{Control>}{Alt>}={/Alt}{/Control}"),
    line: /^layout: panel resize group=\S+ delta=\S+/,
  },
  {
    id: "panel-shrink",
    arrange: treeScene,
    fire: (user) =>
      focusRowAndType(user, "prod", "{Control>}{Alt>}-{/Alt}{/Control}"),
    line: /^layout: panel resize group=\S+ delta=\S+/,
  },
  {
    id: "open-settings",
    arrange: tableScene,
    fire: () => press({ key: ",", ctrlKey: true }),
    line: /^tab: open settings\b/,
    effect: () =>
      expect(
        screen.getByRole("tablist", { name: "Settings sections" }),
      ).toBeInTheDocument(),
  },
  {
    id: "toggle-theme",
    arrange: tableScene,
    fire: () => press({ key: "l", ctrlKey: true, shiftKey: true }),
    line: /^settings: theme mode=\S+/,
    effect: () =>
      expect(document.documentElement.classList.contains("dark")).toBe(true),
  },
  {
    id: "toggle-fullscreen",
    arrange: tableScene,
    fire: () => press({ key: "F11" }),
    line: /^layout: toggle fullscreen=true\b/,
  },
  {
    id: "toggle-split-orientation",
    arrange: sqlScene,
    fire: () => press({ key: "\\", ctrlKey: true }),
    line: /^layout: split orientation=\S+/,
  },
  {
    id: "next-tab",
    arrange: tableScene,
    fire: () => press({ key: "Tab", ctrlKey: true }),
    line: /^tab: next\b/,
    effect: () =>
      expect(tab("app_db")).toHaveAttribute("aria-selected", "true"),
  },
  {
    id: "prev-tab",
    arrange: tableScene,
    fire: () => press({ key: "Tab", ctrlKey: true, shiftKey: true }),
    line: /^tab: prev\b/,
    effect: () =>
      expect(tab("app_db")).toHaveAttribute("aria-selected", "true"),
  },
  {
    id: "nav-back",
    arrange: historyScene,
    fire: () => press({ key: "[", ctrlKey: true }),
    line: /^nav: back\b/,
    effect: () => expect(tab("users")).toHaveAttribute("aria-selected", "true"),
  },
  {
    id: "nav-forward",
    arrange: async (user) => {
      await historyScene(user);
      await user.click(screen.getByRole("button", { name: "probe: go back" }));
      await waitFor(() =>
        expect(tab("users")).toHaveAttribute("aria-selected", "true"),
      );
    },
    fire: () => press({ key: "]", ctrlKey: true }),
    line: /^nav: forward\b/,
    effect: () =>
      expect(tab("orders")).toHaveAttribute("aria-selected", "true"),
  },
  {
    id: "close-tab",
    arrange: tableScene,
    fire: () => press({ key: "w", ctrlKey: true }),
    line: /^tab: close node_id=tbl-users\b/,
    effect: () =>
      expect(screen.queryByRole("tab", { name: "users" })).toBeNull(),
  },
  {
    id: "save-active-editor",
    arrange: async (user) => {
      renderApp({
        openTabIds: ["folder-staging"],
        activeTabId: "folder-staging",
      });
      await waitForShell();
      const [blankKey] = screen
        .getAllByRole("textbox", { name: /^key \d+$/ })
        .filter((input) => (input as HTMLInputElement).value === "");
      await user.type(blankKey, "K");
    },
    fire: () => press({ key: "s", ctrlKey: true }),
    line: /^workspace: dotenv save scope=folder folder_id=folder-staging keys=1\b/,
    effect: () =>
      expect(screen.getByRole("tab", { name: /staging/ })).not.toHaveAttribute(
        "aria-description",
      ),
  },
  {
    id: "close-other-tabs",
    arrange: tableScene,
    fire: () => press({ key: "w", ctrlKey: true, altKey: true }),
    line: /^tab: close others keep_id=tbl-users\b/,
    effect: () =>
      expect(screen.queryByRole("tab", { name: "app_db" })).toBeNull(),
  },
  {
    id: "split-pane-right",
    arrange: tableScene,
    fire: () => press(SPLIT_RIGHT),
    line: /^layout: split pane orientation=horizontal\b/,
    effect: () => expect(panes()).toHaveLength(2),
  },
  {
    id: "split-pane-down",
    arrange: tableScene,
    fire: () => press(SPLIT_DOWN),
    line: /^layout: split pane orientation=vertical\b/,
    effect: () => expect(panes()).toHaveLength(2),
  },
  {
    id: "focus-pane-left",
    arrange: () => splitScene(SPLIT_RIGHT),
    fire: () => press(paneKey("ArrowLeft")),
    line: /^layout: focus pane direction=left\b/,
  },
  {
    id: "focus-pane-right",
    arrange: async () => {
      await splitScene(SPLIT_RIGHT);
      press(paneKey("ArrowLeft"));
    },
    fire: () => press(paneKey("ArrowRight")),
    line: /^layout: focus pane direction=right\b/,
  },
  {
    id: "focus-pane-up",
    arrange: () => splitScene(SPLIT_DOWN),
    fire: () => press(paneKey("ArrowUp")),
    line: /^layout: focus pane direction=up\b/,
  },
  {
    id: "focus-pane-down",
    arrange: async () => {
      await splitScene(SPLIT_DOWN);
      press(paneKey("ArrowUp"));
    },
    fire: () => press(paneKey("ArrowDown")),
    line: /^layout: focus pane direction=down\b/,
  },
  {
    id: "close-pane",
    arrange: () => splitScene(SPLIT_RIGHT),
    fire: () => press({ ...paneKey("W"), code: "KeyW", shiftKey: true }),
    line: /^layout: close pane\b/,
    effect: () => expect(panes()).toHaveLength(1),
  },
  {
    id: "toggle-record-view",
    arrange: tableScene,
    fire: () => fireEvent.keyDown(document.body, { key: "Tab" }),
    line: /^table: record view (on|off)\b/,
  },
  {
    id: "toggle-json-view",
    arrange: tableScene,
    fire: () =>
      fireEvent.keyDown(document.body, {
        key: "j",
        ctrlKey: true,
        shiftKey: true,
      }),
    line: /^table: json view (on|off)\b/,
  },
  {
    id: "toggle-structure-view",
    arrange: tableScene,
    fire: () =>
      fireEvent.keyDown(document.body, {
        key: "i",
        ctrlKey: true,
        shiftKey: true,
      }),
    line: /^table: structure view (on|off)\b/,
  },
  {
    id: "open-find",
    arrange: tableScene,
    fire: async (user) => {
      await user.click(gridRow("Ada"));
      focusGrid();
      await user.keyboard("{Control>}f{/Control}");
    },
    line: /^table: find open\b/,
    effect: () =>
      expect(screen.getByRole("textbox", { name: "Find" })).toBeInTheDocument(),
  },
  {
    id: "refresh-table",
    arrange: tableScene,
    fire: () => fireEvent.keyDown(document.body, { key: "r", ctrlKey: true }),
    line: /^table: refresh table_id=tbl-users\b/,
    effect: () =>
      expect(vi.mocked(fetchTable).mock.calls.length).toBeGreaterThan(1),
  },
  {
    id: "delete-rows",
    arrange: tableScene,
    fire: async (user) => {
      await user.click(gridRow("Ada"));
      focusGrid();
      await user.keyboard("{Backspace}");
    },
    line: /^table: stage kind=delete\b/,
    effect: () =>
      expect(gridRow("Ada").className).toMatch(/line-through|opacity/),
  },
  {
    id: "delete-nodes",
    arrange: treeScene,
    fire: async (user) => {
      await user.click(row("staging"));
      await user.keyboard("{Backspace}");
    },
    line: /^tree: delete requested count=1\b/,
    effect: () => expect(screen.getByRole("dialog")).toBeInTheDocument(),
  },
  {
    id: "run-query",
    arrange: sqlScene,
    fire: async (user) => {
      focusEditor();
      await user.keyboard("{Control>}{Enter}{/Control}");
    },
    line: /^sql: run database_id=db-app\b/,
    effect: () => expect(vi.mocked(executeSql)).toHaveBeenCalled(),
  },
  {
    id: "save-script",
    arrange: sqlScene,
    fire: async (user) => {
      focusEditor();
      await user.keyboard("{Control>}s{/Control}");
    },
    line: /^sql: save script database_id=db-app\b/,
    effect: () => expect(vi.mocked(toast.success)).toHaveBeenCalled(),
  },
  {
    id: "clear-console",
    arrange: tableScene,
    fire: () => press({ key: "K", ctrlKey: true, shiftKey: true }),
    line: /^layout: console clear tab=history\b/,
  },
  {
    id: "close-all-tabs",
    arrange: tableScene,
    fire: () => press({ key: "W", ctrlKey: true, shiftKey: true }),
    line: /^tab: close all count=2\b/,
    effect: () =>
      expect(screen.queryByRole("tab", { name: "users" })).toBeNull(),
  },
  {
    id: "commit-transaction",
    arrange: transactionScene,
    fire: () => press({ key: "Enter", ctrlKey: true, shiftKey: true }),
    line: /^sql: commit review database_id=db-app\b/,
    effect: () =>
      expect(screen.getByText("Commit transaction")).toBeInTheDocument(),
  },
  {
    id: "rollback-transaction",
    arrange: transactionScene,
    fire: () => press({ key: "Backspace", ctrlKey: true, shiftKey: true }),
    line: /^sql: rollback database_id=db-app\b/,
  },
  {
    id: "add-row",
    arrange: tableScene,
    fire: () => press({ key: "i", ctrlKey: true }),
    line: /^table: stage kind=insert\b/,
  },
  {
    id: "clone-rows",
    arrange: selectedRowScene,
    fire: () => press({ key: "d", ctrlKey: true }),
    line: /^table: stage kind=insert\b/,
  },
  {
    id: "undelete-rows",
    arrange: async (user) => {
      await selectedRowScene(user);
      focusGrid();
      await user.keyboard("{Backspace}");
      await waitFor(() =>
        expect(gridRow("Ada").className).toMatch(/line-through|opacity/),
      );
      await user.click(gridRow("Ada"));
    },
    fire: () => press({ key: "u", ctrlKey: true }),
    line: /^table: discard edit_id=tbl-users:delete:1\b/,
  },
  {
    id: "edit-document",
    arrange: async (user) => {
      renderApp({
        openTabIds: ["db-app", "tbl-users"],
        activeTabId: "tbl-users",
        config: {
          engine: "mongodb",
          host: "localhost",
          port: 27017,
          database: "app",
          user: "",
          password: "",
        },
      });
      await waitForShell();
      await screen.findByText("Ada");
      await user.click(gridRow("Ada"));
    },
    fire: () => press({ key: "e", ctrlKey: true }),
    line: /^table: edit document table_id=tbl-users row=0\b/,
  },
  {
    id: "copy-rows-csv",
    arrange: selectedRowScene,
    fire: () => press({ key: "C", ctrlKey: true, shiftKey: true }),
    line: /^table: copy format=CSV rows=1\b/,
  },
  {
    id: "copy-rows-json",
    arrange: selectedRowScene,
    fire: () => press({ key: "Y", ctrlKey: true, shiftKey: true }),
    line: /^table: copy format=JSON rows=1\b/,
  },
  {
    id: "copy-rows-sql",
    arrange: selectedRowScene,
    fire: () => press({ key: "M", ctrlKey: true, shiftKey: true }),
    line: /^table: copy format=SQL rows=1\b/,
  },
  {
    id: "export-rows-csv",
    arrange: selectedRowScene,
    fire: () => press({ key: "S", ctrlKey: true, shiftKey: true }),
    line: /^table: export format=CSV rows=1\b/,
  },
  {
    id: "export-rows-json",
    arrange: selectedRowScene,
    fire: () => press({ key: "X", ctrlKey: true, shiftKey: true }),
    line: /^table: export format=JSON rows=1\b/,
  },
  {
    id: "load-more-rows",
    arrange: async () => {
      vi.mocked(fetchTable).mockResolvedValueOnce({
        ...USERS_ROWS,
        rows: Array.from({ length: 200 }, (_, index) => [
          String(index + 1),
          index === 0 ? "Ada" : `user ${index}`,
        ]),
      });
      await tableScene();
    },
    fire: () => press({ key: "l", ctrlKey: true }),
    line: /^table: fetch page table_id=tbl-users offset=200\b/,
  },
  {
    id: "save-table-changes",
    arrange: draftRowScene,
    fire: () => press({ key: "s", ctrlKey: true }),
    line: /^table: save table_id=tbl-users count=1\b/,
  },
  {
    id: "discard-table-changes",
    arrange: draftRowScene,
    fire: () => press({ key: "D", ctrlKey: true, shiftKey: true }),
    line: /^table: discard table_id=tbl-users count=1\b/,
  },
  {
    id: "generate-mock-data",
    arrange: tableScene,
    fire: () => press({ key: "g", ctrlKey: true }),
    line: /^mock: open\b/,
    effect: () =>
      expect(screen.getByLabelText("Mock data")).toBeInTheDocument(),
  },
  {
    id: "rename-node",
    arrange: async (user) => {
      await treeScene();
      await user.click(row("staging"));
    },
    fire: () => press({ key: "F2" }),
    line: /^tree: rename start node_id=folder-staging\b/,
    effect: () =>
      expect(
        screen.getByRole("textbox", { name: "Rename" }),
      ).toBeInTheDocument(),
  },
  {
    id: "toggle-connection",
    arrange: async (user) => {
      await treeScene();
      await user.click(row("app_db"));
    },
    fire: () => press({ key: "O", ctrlKey: true, shiftKey: true }),
    line: /^tree: disconnect database_id=db-app\b/,
  },
  {
    id: "backup-database",
    arrange: async (user) => {
      await treeScene();
      await user.click(row("app_db"));
    },
    fire: () => press({ key: "B", ctrlKey: true, shiftKey: true }),
    line: /^backup: start database_id=db-app\b/,
  },
  {
    id: "edit-folder-env",
    arrange: async (user) => {
      await treeScene();
      await user.click(row("staging"));
    },
    fire: () => press({ key: "E", ctrlKey: true, shiftKey: true }),
    line: /^tab: open node_id=folder-staging\b/,
    effect: () => expect(tab("staging")).toBeInTheDocument(),
  },
  {
    id: "cancel-query",
    arrange: async (user) => {
      vi.mocked(executeSql).mockReturnValueOnce(new Promise(() => {}));
      await sqlScene();
      focusEditor();
      await user.keyboard("{Control>}{Enter}{/Control}");
      await waitFor(() => expect(vi.mocked(executeSql)).toHaveBeenCalled());
    },
    fire: () => press({ key: ".", ctrlKey: true }),
    line: /^sql: cancel database_id=db-app\b/,
  },
  {
    id: "new-script",
    arrange: sqlScene,
    fire: () => press({ key: "t", ctrlKey: true }),
    line: /^sql: new script database_id=db-app\b/,
  },
  {
    id: "delete-script",
    arrange: async () => {
      await sqlScene();
      (document.activeElement as HTMLElement | null)?.blur();
    },
    fire: () => press({ key: "Backspace", ctrlKey: true, altKey: true }),
    line: /^sql: delete script database_id=db-app\b/,
  },
  {
    id: "tree-nav-up",
    arrange: treeScene,
    fire: (user) => focusRowAndType(user, "team", "{ArrowUp}"),
    line: /^tree: select node_id=folder-prod mode=replace\b/,
    effect: () => expect(row("prod")).toHaveFocus(),
  },
  {
    id: "tree-nav-down",
    arrange: treeScene,
    fire: (user) => focusRowAndType(user, "prod", "{ArrowDown}"),
    line: /^tree: select node_id=folder-team mode=replace\b/,
    effect: () => expect(row("team")).toHaveFocus(),
  },
  {
    id: "tree-nav-first",
    arrange: treeScene,
    fire: (user) => focusRowAndType(user, "team", "{Home}"),
    line: /^tree: select node_id=folder-prod mode=replace\b/,
    effect: () => expect(row("prod")).toHaveFocus(),
  },
  {
    id: "tree-nav-last",
    arrange: treeScene,
    fire: (user) => focusRowAndType(user, "prod", "{End}"),
    line: /^tree: select node_id=db-scratch mode=replace\b/,
    effect: () => expect(row("scratch_db")).toHaveFocus(),
  },
  {
    id: "tree-expand",
    arrange: treeScene,
    fire: (user) => focusRowAndType(user, "staging", "{ArrowRight}"),
    line: /^tree: (expand|collapse) node_id=folder-staging\b/,
    effect: () => expect(row("admin_db")).toBeInTheDocument(),
  },
  {
    id: "tree-collapse",
    arrange: treeScene,
    fire: (user) => focusRowAndType(user, "prod", "{ArrowLeft}"),
    line: /^tree: (expand|collapse) node_id=folder-prod\b/,
    effect: () =>
      expect(screen.queryByRole("treeitem", { name: "team" })).toBeNull(),
  },
  {
    id: "tree-activate",
    arrange: treeScene,
    fire: (user) => focusRowAndType(user, "staging", "{Enter}"),
    line: /^tree: (expand|collapse) node_id=folder-staging\b/,
    effect: () => expect(row("admin_db")).toBeInTheDocument(),
  },
  {
    id: "tree-extend-up",
    arrange: treeScene,
    fire: (user) => focusRowAndType(user, "team", "{Shift>}{ArrowUp}{/Shift}"),
    line: /^tree: select node_id=folder-prod mode=range\b/,
    effect: () => expect(row("prod")).toHaveAttribute("aria-selected", "true"),
  },
  {
    id: "tree-extend-down",
    arrange: treeScene,
    fire: (user) =>
      focusRowAndType(user, "prod", "{Shift>}{ArrowDown}{/Shift}"),
    line: /^tree: select node_id=folder-team mode=range\b/,
    effect: () => expect(row("team")).toHaveAttribute("aria-selected", "true"),
  },
  {
    id: "tree-move-up",
    arrange: treeScene,
    fire: (user) =>
      focusRowAndType(user, "scratch_db", "{Alt>}{ArrowUp}{/Alt}"),
    line: /^tree: move node_id=db-scratch\b/,
    effect: () => expect(isBefore("scratch_db", "staging")).toBe(true),
  },
  {
    id: "tree-move-down",
    arrange: treeScene,
    fire: (user) => focusRowAndType(user, "staging", "{Alt>}{ArrowDown}{/Alt}"),
    line: /^tree: move node_id=folder-staging\b/,
    effect: () => expect(isBefore("scratch_db", "staging")).toBe(true),
  },
  {
    id: "tree-outdent",
    arrange: treeScene,
    fire: (user) => focusRowAndType(user, "team", "{Alt>}{ArrowLeft}{/Alt}"),
    line: /^tree: move node_id=folder-team\b/,
  },
  {
    id: "tree-nest",
    arrange: treeScene,
    fire: (user) =>
      focusRowAndType(user, "staging", "{Alt>}{ArrowRight}{/Alt}"),
    line: /^tree: move node_id=folder-staging\b/,
  },
  {
    id: "open-context-menu",
    arrange: treeScene,
    fire: (user) => focusRowAndType(user, "staging", "{Shift>}{F10}{/Shift}"),
    line: /^tree: context menu\b/,
    effect: () =>
      expect(
        screen.getByRole("menuitem", { name: /rename/i }),
      ).toBeInTheDocument(),
  },
];

function caseFor(id: ShortcutActionId): Case {
  const found = CASES.find((c) => c.id === id);
  if (!found) {
    throw new Error(`no shortcut logging case for ${id}`);
  }
  return found;
}

describe("shortcut action logging", () => {
  // AC-014, AC-010, TC-016, TC-011 - behavior: firing each binding in its scope writes exactly one
  // line naming the action, with an allowed area prefix. The table is keyed off the registry, so a
  // registry action without a case fails here rather than going untested.
  it.each(
    SHORTCUT_ACTIONS.map((action) => [action.id, caseFor(action.id)] as const),
  )(
    "should write one line naming the action if the %s shortcut fires",
    async (_id, testCase) => {
      const user = userEvent.setup();
      await testCase.arrange(user);
      clearLogLines();

      await testCase.fire(user);

      if (testCase.effect) {
        await waitFor(testCase.effect);
      }
      await waitFor(() => expect(linesMatching(testCase.line)).toHaveLength(1));
    },
  );
});

describe("shortcut guards", () => {
  // AC-014 (edge: a guarded shortcut that no-ops writes no line) - behavior: close-tab writes one
  // line for the real close and none when it fires again with no active tab.
  it("should write a close line for a real close and none if close-tab fires with no active tab", async () => {
    renderApp({ openTabIds: ["db-scratch"], activeTabId: "db-scratch" });
    await waitForShell();
    clearLogLines();

    press({ key: "w", ctrlKey: true });
    await waitFor(() =>
      expect(screen.queryByRole("tab", { name: "scratch_db" })).toBeNull(),
    );
    press({ key: "w", ctrlKey: true });

    await waitFor(() => expect(linesMatching(/^tab: close\b/)).toHaveLength(1));
  });

  // AC-019 (edge: resizeFocusedPanel with no resolvable target writes no line) - behavior: an expand
  // with the content area last clicked writes nothing; with the tree focused it writes one line.
  it("should write no resize line without a target panel and one with the tree focused", async () => {
    const user = userEvent.setup();
    renderApp({ expandedIds: ["folder-prod", "folder-team"] });
    await waitForShell();
    clearLogLines();

    (document.activeElement as HTMLElement | null)?.blur();
    await user.click(document.getElementById("content") as HTMLElement);
    await user.keyboard("{Control>}{Alt>}={/Alt}{/Control}");
    expect(linesMatching(/^layout: panel resize\b/)).toHaveLength(0);

    await focusRowAndType(user, "prod", "{Control>}{Alt>}={/Alt}{/Control}");

    await waitFor(() =>
      expect(linesMatching(/^layout: panel resize\b/)).toHaveLength(1),
    );
  });
});
