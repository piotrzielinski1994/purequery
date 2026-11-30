import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContentHeader } from "@/components/workspace/content-header";
import { TableCard } from "@/components/workspace/table-card";
import {
  useWorkspace,
  WorkspaceProvider,
} from "@/components/workspace/workspace-context";
import { countTable, fetchTable, fetchTableStructure } from "@/lib/tauri";
import type {
  ConnectionConfig,
  TableColumn,
  TableRows,
  TableStructure,
  TreeNode,
} from "@/lib/workspace/model";
import {
  clearLogLines,
  expectAreaPrefixed,
  logLines,
} from "@/test/log-capture";

vi.mock("@/lib/logging/log", async () =>
  (await import("@/test/log-capture")).createLogModuleMock(),
);

vi.mock("@/lib/tauri", () => ({
  fetchTable: vi.fn(),
  countTable: vi.fn(),
  fetchTableStructure: vi.fn(),
  applyRowMutations: vi.fn(),
  disconnectDatabase: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
  Toaster: () => null,
}));

const ORDERS_ID = "db-ppp::public::orders";
const CUSTOMERS_ID = "db-ppp::public::customers";

const pgConfig: ConnectionConfig = {
  engine: "postgres",
  host: "localhost",
  port: 5432,
  database: "ppp",
  user: "postgres",
  password: "postgres",
};

function tableNode(id: string, name: string) {
  return {
    kind: "table" as const,
    id,
    name,
    schema: "public",
    columns: [],
    rows: [],
  };
}

const pgTree: TreeNode[] = [
  {
    kind: "database",
    id: "db-ppp",
    name: "ppp",
    accentColor: null,
    readOnly: false,
    manualCommit: false,
    defaultSchema: null,
    engine: "postgres",
    host: "localhost",
    port: 5432,
    database: "ppp",
    user: "postgres",
    password: "postgres",
    tables: [
      tableNode(ORDERS_ID, "orders"),
      tableNode(CUSTOMERS_ID, "customers"),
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

const ordersRows: TableRows = {
  columns: [column("id"), column("customer_id")],
  rows: [["1", "42"]],
  primaryKey: "id",
};

const customerFkStructure: TableStructure = {
  columns: [],
  indexes: [],
  foreignKeys: [
    {
      name: "orders_customer_fk",
      columns: ["customer_id"],
      referencedTable: "customers",
      referencedSchema: "public",
      referencedColumns: ["id"],
    },
  ],
  constraints: [],
};

function NavProbe() {
  const { openNode, goBack, activeTabId } = useWorkspace();
  return (
    <div>
      <span data-testid="active-tab">{activeTabId ?? ""}</span>
      <button type="button" onClick={() => openNode(ORDERS_ID)}>
        open orders
      </button>
      <button type="button" onClick={goBack}>
        go back
      </button>
    </div>
  );
}

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <WorkspaceProvider
        tree={pgTree}
        initialConnections={[["db-ppp", pgConfig]]}
      >
        <NavProbe />
        <ContentHeader />
        <TableCard />
      </WorkspaceProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  clearLogLines();
  vi.mocked(countTable).mockResolvedValue(0);
  vi.mocked(fetchTable).mockResolvedValue(ordersRows);
  vi.mocked(fetchTableStructure).mockResolvedValue(customerFkStructure);
});

afterEach(() => {
  expectAreaPrefixed();
});

describe("tab and navigation logging", () => {
  // AC-016, TC-019 - behavior: open table A, follow its FK to B, go back -> an open line, a
  // follow-fk line naming the target table id, and a nav-back line, in that order.
  it("should write open, follow-fk and back lines in order if a table is opened, an FK followed and Back used", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: "open orders" }));
    const header = await screen.findByRole("columnheader", {
      name: "customer_id",
    });
    await waitFor(() => expect(header).toHaveTextContent("FK"));

    fireEvent.contextMenu(screen.getByText("42").closest("tr") as HTMLElement);
    await user.click(
      screen.queryByRole("menuitem", {
        name: "Go to customers (customer_id=42)",
      }) ?? screen.getByText("Go to customers (customer_id=42)"),
    );
    await waitFor(() =>
      expect(screen.getByTestId("active-tab")).toHaveTextContent(CUSTOMERS_ID),
    );

    await user.click(screen.getByRole("button", { name: "go back" }));
    await waitFor(() =>
      expect(screen.getByTestId("active-tab")).toHaveTextContent(ORDERS_ID),
    );

    const messages = logLines()
      .filter((line) => line.level === "info")
      .map((line) => line.message);
    const openAt = messages.findIndex((m) =>
      m.startsWith(`tab: open node_id=${ORDERS_ID}`),
    );
    const followAt = messages.findIndex((m) =>
      m.startsWith(`nav: follow fk table_id=${CUSTOMERS_ID}`),
    );
    const backAt = messages.findIndex((m) => m.startsWith("nav: back"));
    expect(openAt).toBeGreaterThanOrEqual(0);
    expect(followAt).toBeGreaterThan(openAt);
    expect(backAt).toBeGreaterThan(followAt);
  });
});
