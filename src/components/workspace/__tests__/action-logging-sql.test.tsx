import { EditorView } from "@codemirror/view";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Console } from "@/components/workspace/console";
import { ScriptTab } from "@/components/workspace/script-tab";
import { SqlTab } from "@/components/workspace/sql-tab";
import { WorkspaceProvider } from "@/components/workspace/workspace-context";
import type { ScriptRunner } from "@/lib/script/runner";
import { executeSql, type QueryOutcome } from "@/lib/tauri";
import type {
  ConnectionConfig,
  DatabaseNode,
  TreeNode,
} from "@/lib/workspace/model";
import {
  clearLogLines,
  expectAreaPrefixed,
  linesMatching,
  logLines,
} from "@/test/log-capture";

vi.mock("@/lib/logging/log", async () =>
  (await import("@/test/log-capture")).createLogModuleMock(),
);

vi.mock("@/lib/tauri", () => ({
  executeSql: vi.fn(),
  executeMongo: vi.fn(() => Promise.resolve([])),
  cancelQuery: vi.fn(() => Promise.resolve()),
  connectDatabase: vi.fn(() => Promise.resolve({ tables: [], views: [] })),
  disconnectDatabase: vi.fn(),
  fetchSchema: vi.fn(() => Promise.resolve([])),
  fetchTable: vi.fn(),
  countTable: vi.fn(),
  applyRowMutations: vi.fn(),
}));

vi.mock("sonner", () => ({
  Toaster: () => null,
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
  },
}));

const mockExecute = vi.mocked(executeSql);

const DB_ID = "db-ppp";

const config: ConnectionConfig = {
  engine: "postgres",
  host: "localhost",
  port: 5432,
  database: "ppp",
  user: "postgres",
  password: "postgres",
};

function databaseNode(overrides: Partial<DatabaseNode> = {}): DatabaseNode {
  return {
    kind: "database",
    accentColor: null,
    readOnly: false,
    manualCommit: false,
    defaultSchema: null,
    id: DB_ID,
    name: "ppp",
    engine: "postgres",
    host: "localhost",
    port: 5432,
    database: "ppp",
    user: "postgres",
    password: "postgres",
    tables: [],
    views: [],
    sql: "SELECT 1",
    savedScripts: [],
    savedJsScripts: [{ name: "s1", code: "return 1;" }],
    variables: [],
    result: {
      status: "success",
      timeMs: 0,
      rowCount: 0,
      columns: [],
      rows: [],
      message: "",
    },
    ...overrides,
  } as DatabaseNode;
}

function newClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function renderSql() {
  const tree: TreeNode[] = [databaseNode()];
  return render(
    <QueryClientProvider client={newClient()}>
      <WorkspaceProvider
        tree={tree}
        initialActiveTabId={DB_ID}
        initialConnections={[[DB_ID, config]]}
      >
        <SqlTab />
        <Console />
      </WorkspaceProvider>
    </QueryClientProvider>,
  );
}

type Handlers = Parameters<ScriptRunner["run"]>[2];

function renderScript() {
  const state: { handlers: Handlers | null } = { handlers: null };
  const runner: ScriptRunner = {
    run(_code, _engine, handlers) {
      state.handlers = handlers;
    },
    terminate() {},
  };
  const tree: TreeNode[] = [databaseNode()];
  render(
    <QueryClientProvider client={newClient()}>
      <WorkspaceProvider
        tree={tree}
        initialActiveTabId={DB_ID}
        initialConnections={[[DB_ID, config]]}
      >
        <ScriptTab runner={runner} />
        <Console />
      </WorkspaceProvider>
    </QueryClientProvider>,
  );
  return { state };
}

function liveView(container: HTMLElement): EditorView {
  const editorEl = container.querySelector<HTMLElement>(".cm-editor");
  if (!editorEl) {
    throw new Error(".cm-editor not found");
  }
  const view = EditorView.findFromDOM(editorEl);
  if (!view) {
    throw new Error("live EditorView not found");
  }
  return view;
}

function replaceDoc(view: EditorView, text: string) {
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: text },
  });
}

function outcome(statement: string): QueryOutcome {
  return {
    statement,
    columns: ["n"],
    rows: [["1"]],
    rowsAffected: 1,
    returnsRows: true,
    message: "SELECT 1",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  clearLogLines();
});

afterEach(() => {
  expectAreaPrefixed();
});

describe("SQL action logging", () => {
  // AC-018, AC-012, TC-021 - behavior: a 3-statement run writes a line with statements=3 and no
  // line carries the SQL text or a value from it.
  it("should write a run line with statements=3 and no SQL text if a 3-statement buffer runs", async () => {
    const user = userEvent.setup();
    mockExecute.mockResolvedValue([
      outcome("SELECT 'pii@x.com'"),
      outcome("SELECT 2"),
      outcome("SELECT 3"),
    ]);
    const { container } = renderSql();

    replaceDoc(liveView(container), "SELECT 'pii@x.com';\nSELECT 2;\nSELECT 3");
    await user.click(screen.getByRole("button", { name: /^run/i }));

    await waitFor(() =>
      expect(
        linesMatching(
          new RegExp(
            `^sql: run\\b.*database_id=${DB_ID}\\b.*\\bstatements=3\\b`,
          ),
        ),
      ).toHaveLength(1),
    );
    expect(
      logLines().filter(
        (line) =>
          /SELECT/i.test(line.message) || line.message.includes("pii@x.com"),
      ),
    ).toEqual([]);
  });

  // AC-018, TC-021 - behavior: cancelling a running query writes one cancel line.
  it("should write one sql cancel line if a running query is cancelled", async () => {
    const user = userEvent.setup();
    mockExecute.mockReturnValueOnce(new Promise(() => {}));
    const { container } = renderSql();

    replaceDoc(liveView(container), "SELECT pg_sleep(10)");
    await user.click(screen.getByRole("button", { name: /^run/i }));
    await user.click(await screen.findByRole("button", { name: /cancel/i }));

    await waitFor(() =>
      expect(
        linesMatching(
          new RegExp(`^sql: cancel database_id=${DB_ID}\\b`),
          "info",
        ),
      ).toHaveLength(1),
    );
  });

  // AC-023, TC-026 (editor-typing half) - behavior: 20 editor keystrokes write no line at all; the
  // run that follows does.
  it("should write no line while 20 characters are typed and a run line once the query runs", async () => {
    const user = userEvent.setup();
    mockExecute.mockResolvedValue([outcome("SELECT 12345678901234")]);
    const { container } = renderSql();
    const view = liveView(container);
    replaceDoc(view, "");
    clearLogLines();

    for (const char of "SELECT 1234567890123") {
      view.dispatch({
        changes: { from: view.state.doc.length, insert: char },
      });
    }
    expect(view.state.doc.length).toBe(20);
    expect(logLines()).toEqual([]);

    await user.click(screen.getByRole("button", { name: /^run/i }));

    await waitFor(() =>
      expect(linesMatching(/^sql: run\b/).length).toBeGreaterThan(0),
    );
  });
});

describe("script action logging", () => {
  // AC-018, AC-022, TC-021 - behavior: a JS script that throws writes an error line with the error.
  it("should write a script error line with the error text if the JS script throws", async () => {
    const user = userEvent.setup();
    const { state } = renderScript();

    await user.click(screen.getByRole("button", { name: /^run$/i }));
    act(() => state.handlers?.onError("boom from script"));

    await waitFor(() =>
      expect(
        linesMatching(/^script: .*boom from script/, "error"),
      ).toHaveLength(1),
    );
  });
});
