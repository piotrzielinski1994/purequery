import { EditorView } from "@codemirror/view";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Console } from "@/components/workspace/console";
import { SqlTab } from "@/components/workspace/sql-tab";
import { WorkspaceProvider } from "@/components/workspace/workspace-context";
import { executeSql, type QueryOutcome } from "@/lib/tauri";
import type { ConnectionConfig, TreeNode } from "@/lib/workspace/model";

vi.mock("@/lib/tauri", () => ({
  executeSql: vi.fn(),
  cancelQuery: vi.fn(),
  connectDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  fetchTable: vi.fn(),
  countTable: vi.fn(),
  applyRowMutations: vi.fn(),
  fetchSchema: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const mockExecute = vi.mocked(executeSql);

const config: ConnectionConfig = {
  engine: "postgres",
  host: "localhost",
  port: 5432,
  database: "ppp",
  user: "postgres",
  password: "postgres",
};

const CONNECTION_ID = "db-ppp";

const tree: TreeNode[] = [
  {
    kind: "database",
    accentColor: null,
    readOnly: false,
    manualCommit: false,
    defaultSchema: null,
    id: CONNECTION_ID,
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
  },
];

function renderSql(opts?: { connected?: boolean }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <WorkspaceProvider
        tree={tree}
        initialActiveTabId={CONNECTION_ID}
        initialConnections={opts?.connected ? [[CONNECTION_ID, config]] : []}
      >
        <SqlTab />
        <Console />
      </WorkspaceProvider>
    </QueryClientProvider>,
  );
}

// jsdom cannot simulate CodeMirror keystroke typing, so reach the live EditorView and dispatch
// document transactions directly (same approach as sql-run.test.tsx).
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

function outcome(overrides: Partial<QueryOutcome>): QueryOutcome {
  return {
    statement: "",
    columns: [],
    rows: [],
    rowsAffected: 0,
    returnsRows: false,
    message: "",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockExecute.mockResolvedValue([
    outcome({
      statement: "SELECT id, name FROM users",
      columns: ["id", "name"],
      columnTypes: ["int4", "varchar"],
      rows: [
        ["1", "Ada"],
        ["2", "Linus"],
      ],
      rowsAffected: 2,
      returnsRows: true,
      message: "SELECT 2",
    }),
  ]);
});

async function runQuery() {
  const user = userEvent.setup();
  const { container } = renderSql({ connected: true });
  replaceDoc(liveView(container), "SELECT id, name FROM users");
  await user.click(screen.getByRole("button", { name: /run/i }));
  await screen.findByText("Linus");
  return user;
}

describe("SQL result record view (Tab)", () => {
  it("should switch the clicked result row to the record view on Tab and back on a second Tab", async () => {
    const user = await runQuery();

    await user.click(screen.getByText("Linus"));
    await user.keyboard("{Tab}");

    const record = screen.getByRole("list", { name: "Record" });
    expect(within(record).getByText("Linus")).toBeInTheDocument();
    expect(within(record).queryByText("Ada")).not.toBeInTheDocument();
    expect(screen.getByText("Row 2 of 2")).toBeInTheDocument();

    await user.keyboard("{Tab}");

    expect(
      screen.queryByRole("list", { name: "Record" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getByText("2 rows")).toBeInTheDocument();
  });

  it("should not switch to the record view on Tab when focus is outside the result pane", async () => {
    const user = await runQuery();

    screen.getByRole("button", { name: /run/i }).focus();
    await user.keyboard("{Tab}");

    expect(
      screen.queryByRole("list", { name: "Record" }),
    ).not.toBeInTheDocument();
  });

  it("should colour the result cells by the returned column types", async () => {
    await runQuery();

    expect(screen.getByText("Ada").className).toContain("text-green-600");
    expect(screen.getByText("2").className).toContain("text-blue-600");
  });
});
