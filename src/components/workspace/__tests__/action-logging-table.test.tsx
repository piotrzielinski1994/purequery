import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Console } from "@/components/workspace/console";
import { TableCard } from "@/components/workspace/table-card";
import {
  type CellMutation,
  useWorkspace,
  WorkspaceProvider,
} from "@/components/workspace/workspace-context";
import { applyRowMutations, countTable, fetchTable } from "@/lib/tauri";
import type {
  ConnectionConfig,
  TableColumn,
  TableRows,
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
  fetchTable: vi.fn(),
  countTable: vi.fn(),
  fetchTableStructure: vi.fn(() =>
    Promise.resolve({
      columns: [],
      indexes: [],
      foreignKeys: [],
      constraints: [],
    }),
  ),
  applyRowMutations: vi.fn(),
}));

vi.mock("sonner", () => ({
  Toaster: () => null,
  toast: { success: vi.fn(), error: vi.fn() },
}));

const mockFetch = vi.mocked(fetchTable);
const mockCount = vi.mocked(countTable);
const mockApply = vi.mocked(applyRowMutations);

const TABLE_ID = "db-ppp::users";

const config: ConnectionConfig = {
  engine: "postgres",
  host: "localhost",
  port: 5432,
  database: "ppp",
  user: "postgres",
  password: "postgres",
};

const connectedTree: TreeNode[] = [
  {
    kind: "database",
    accentColor: null,
    readOnly: false,
    manualCommit: false,
    defaultSchema: null,
    id: "db-ppp",
    name: "ppp",
    engine: "postgres",
    host: "localhost",
    port: 5432,
    database: "ppp",
    user: "postgres",
    password: "postgres",
    tables: [
      {
        kind: "table",
        id: TABLE_ID,
        name: "users",
        schema: null,
        columns: [],
        rows: [],
      },
    ],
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
  },
];

function column(name: string): TableColumn {
  return {
    name,
    dataType: "text",
    nullable: true,
    isPrimaryKey: name === "id",
  };
}

function rowsResult(rows: (string | null)[][]): TableRows {
  return {
    columns: [column("id"), column("name")],
    rows,
    primaryKey: "id",
  };
}

function renderLive() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <WorkspaceProvider
        tree={connectedTree}
        initialActiveTabId={TABLE_ID}
        initialConnections={[["db-ppp", config]]}
      >
        <TableCard />
        <Console />
      </WorkspaceProvider>
    </QueryClientProvider>,
  );
}

function gridRows() {
  return within(screen.getByRole("table")).getAllByRole("row").slice(1);
}

const rowFor = (text: string) =>
  screen.getByText(text).closest("tr") as HTMLElement;

async function editCell(
  user: ReturnType<typeof userEvent.setup>,
  from: string,
  to: string,
) {
  await user.dblClick(await screen.findByText(from));
  const input = screen.getByDisplayValue(from);
  await user.clear(input);
  await user.type(input, to);
  await user.keyboard("{Enter}");
}

async function deleteRow(
  user: ReturnType<typeof userEvent.setup>,
  text: string,
) {
  fireEvent.contextMenu(rowFor(text));
  await user.click(await screen.findByRole("menuitem", { name: /^delete/i }));
}

beforeEach(() => {
  vi.clearAllMocks();
  clearLogLines();
  mockCount.mockResolvedValue(0);
});

afterEach(() => {
  expectAreaPrefixed();
});

describe("table action logging", () => {
  // AC-017, AC-012, TC-020 - behavior: 2 staged cell edits + 1 staged delete write 3 stage lines,
  // Save writes one save line with count=3, and no line carries a cell value.
  it("should write one stage line per staged change and one save line with count=3 if 3 changes are saved", async () => {
    const user = userEvent.setup();
    mockFetch.mockResolvedValue(
      rowsResult([
        ["1", "Ada"],
        ["2", "Bo"],
        ["3", "Cy"],
      ]),
    );
    mockApply.mockResolvedValue(3);
    renderLive();
    await screen.findByText("Cy");

    await editCell(user, "Ada", "Adah-pii");
    await editCell(user, "Bo", "Bob-pii");
    await deleteRow(user, "Cy");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() =>
      expect(
        linesMatching(
          new RegExp(`^table: save table_id=${TABLE_ID} count=3\\b`),
          "info",
        ),
      ).toHaveLength(1),
    );
    expect(linesMatching(/^table: stage kind=cell\b/, "info")).toHaveLength(2);
    expect(linesMatching(/^table: stage kind=delete\b/, "info")).toHaveLength(
      1,
    );
    expect(
      logLines().filter(
        (line) =>
          line.message.includes("Adah-pii") || line.message.includes("Bob-pii"),
      ),
    ).toEqual([]);
  });

  // AC-017, AC-022, TC-020 - behavior: a failing Save writes an error line with the error text.
  it("should write a table save error line with the error text if Save fails", async () => {
    const user = userEvent.setup();
    mockFetch.mockResolvedValue(rowsResult([["1", "Ada"]]));
    mockApply.mockRejectedValue(new Error("deadlock detected"));
    renderLive();
    await screen.findByText("Ada");

    await deleteRow(user, "Ada");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() =>
      expect(
        linesMatching(/^table: save failed .*deadlock detected/, "error"),
      ).toHaveLength(1),
    );
  });

  // AC-023, TC-026 (grid half) - behavior: selecting 10 grid rows writes no info line, only debug
  // selection lines.
  it("should write only debug selection lines and no info line if 10 grid rows are selected", async () => {
    const user = userEvent.setup();
    const names = Array.from({ length: 10 }, (_, i) => `name-${i + 1}`);
    mockFetch.mockResolvedValue(
      rowsResult(names.map((name, i) => [String(i + 1), name])),
    );
    renderLive();
    await screen.findByText("name-10");
    expect(gridRows()).toHaveLength(10);
    clearLogLines();

    await user.click(rowFor("name-1"));
    await user.keyboard("{Meta>}");
    for (const name of names.slice(1)) {
      await user.click(rowFor(name));
    }
    await user.keyboard("{/Meta}");

    expect(linesMatching(/^table: select\b/, "debug").length).toBeGreaterThan(
      0,
    );
    expect(
      logLines().filter(
        (line) => line.level !== "debug" && line.level !== "trace",
      ),
    ).toEqual([]);
  });
});

function StageProbe() {
  const { upsertPendingEdit } = useWorkspace();
  const edit: CellMutation = {
    id: "edit-1",
    tableId: TABLE_ID,
    tableName: "users",
    sql: 'UPDATE "users" SET "name" = \'x\' WHERE "id" = \'1\'',
    kind: "cell",
    column: "name",
    rowIndex: 0,
    pkValue: "1",
    oldValue: "Ada",
    newValue: "x",
  };
  return (
    <button type="button" onClick={() => upsertPendingEdit(edit)}>
      stage edit-1
    </button>
  );
}

describe("table staging re-stage logging", () => {
  // AC-023 (edge: JSON-view debounce re-stages the same edit id) - behavior: the first stage of an
  // edit id is info, a re-stage of the SAME id is debug.
  it("should write info for a new edit id and debug for a re-stage of the same id", async () => {
    const user = userEvent.setup();
    render(
      <WorkspaceProvider tree={connectedTree}>
        <StageProbe />
      </WorkspaceProvider>,
    );

    await user.click(screen.getByRole("button", { name: "stage edit-1" }));
    await user.click(screen.getByRole("button", { name: "stage edit-1" }));

    expect(
      linesMatching(/^table: stage kind=cell .*edit_id=edit-1\b/, "info"),
    ).toHaveLength(1);
    expect(
      linesMatching(/^table: stage kind=cell .*edit_id=edit-1\b/, "debug"),
    ).toHaveLength(1);
  });
});
