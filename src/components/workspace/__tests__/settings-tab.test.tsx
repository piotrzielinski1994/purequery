import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureTree } from "@/components/workspace/__tests__/fixtures";
import { SettingsTab } from "@/components/workspace/settings-tab";
import { SidebarTree } from "@/components/workspace/sidebar-tree";
import { __resetInFlightConnects } from "@/components/workspace/use-connection";
import { WorkspaceProvider } from "@/components/workspace/workspace-context";
import { cancelConnect, connectDatabase } from "@/lib/tauri";
import type {
  DatabaseNode,
  QueryResult,
  TreeNode,
} from "@/lib/workspace/model";

vi.mock("@/lib/tauri", () => ({
  connectDatabase: vi.fn(),
  fetchSchema: vi.fn(() => Promise.resolve([])),
  disconnectDatabase: vi.fn(),
  cancelConnect: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockConnect = vi.mocked(connectDatabase);
const mockCancel = vi.mocked(cancelConnect);
const mockToast = vi.mocked(toast);

function renderSettings(opts?: {
  activeTabId?: string;
  expanded?: string[];
  children?: ReactNode;
  connected?: boolean;
}) {
  const activeTabId = opts?.activeTabId ?? "db-admin";
  return render(
    <WorkspaceProvider
      tree={fixtureTree}
      initialActiveTabId={activeTabId}
      initialExpandedIds={opts?.expanded ?? []}
      initialConnections={
        opts?.connected
          ? [
              [
                activeTabId,
                {
                  engine: "postgres",
                  host: "db.internal",
                  port: 5433,
                  database: "admin",
                  user: "seed_admin",
                  password: "s3cr3t-pw",
                },
              ],
            ]
          : []
      }
    >
      <SettingsTab />
      {opts?.children}
    </WorkspaceProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  __resetInFlightConnects();
});

describe("SettingsTab", () => {
  // AC-002, AC-001 - behavior (engine selector shows the node's engine)
  it("should show the active database's engine in the selector trigger", () => {
    renderSettings();
    expect(screen.getByRole("combobox", { name: /type/i })).toHaveTextContent(
      /postgres/i,
    );
  });

  // AC-002 - behavior (form seeded from active node)
  it("should seed host, port, database and user from the active database node", () => {
    renderSettings();
    expect(screen.getByRole("textbox", { name: /host/i })).toHaveValue(
      "db.internal",
    );
    expect(screen.getByRole("textbox", { name: /port/i })).toHaveValue("5433");
    expect(screen.getByRole("textbox", { name: /database/i })).toHaveValue(
      "admin",
    );
    expect(screen.getByRole("textbox", { name: /user/i })).toHaveValue(
      "seed_admin",
    );
  });

  // AC-002 - behavior (password masked by default)
  it("should mask the password field by default", () => {
    renderSettings();
    expect(screen.getByLabelText("Password", { exact: true })).toHaveAttribute(
      "type",
      "password",
    );
  });

  // AC-002 - behavior (show/hide toggle reveals the password)
  it("should reveal the password as plain text when the show-password button is clicked", async () => {
    const user = userEvent.setup();
    renderSettings();

    await user.click(screen.getByRole("button", { name: /show password/i }));

    expect(screen.getByLabelText("Password", { exact: true })).toHaveAttribute(
      "type",
      "text",
    );
  });

  // AC-003, TC-001 - behavior (Connect calls the backend once with the form config)
  it("should invoke connectDatabase once with the current form config when Connect is clicked", async () => {
    const user = userEvent.setup();
    mockConnect.mockResolvedValueOnce({
      tables: [
        { schema: null, name: "a" },
        { schema: null, name: "b" },
      ],
      views: [],
    });
    renderSettings();

    await user.click(screen.getByRole("button", { name: /^connect$/i }));

    expect(mockConnect).toHaveBeenCalledTimes(1);
    expect(mockConnect).toHaveBeenCalledWith(
      "db-admin",
      expect.objectContaining({
        engine: "postgres",
        host: "db.internal",
        port: 5433,
        database: "admin",
        user: "seed_admin",
        password: "s3cr3t-pw",
      }),
    );
  });

  // behavior (a stuck connect shows Cancel; clicking it aborts via the connect-namespaced key)
  it("should show Cancel while connecting and abort the connect when clicked", async () => {
    const user = userEvent.setup();
    // Never-resolving connect holds the "connecting" state so the button stays "Cancel".
    mockConnect.mockReturnValueOnce(new Promise(() => {}));
    renderSettings();

    await user.click(screen.getByRole("button", { name: /^connect$/i }));

    const cancelButton = await screen.findByRole("button", {
      name: /^cancel$/i,
    });
    await user.click(cancelButton);

    expect(mockCancel).toHaveBeenCalledWith("db-admin");
  });

  // AC-003 - behavior (Connect sends edited values)
  it("should send the edited host to the backend when the host was changed before connecting", async () => {
    const user = userEvent.setup();
    mockConnect.mockResolvedValueOnce({ tables: [], views: [] });
    renderSettings();

    const host = screen.getByRole("textbox", { name: /host/i });
    await user.clear(host);
    await user.type(host, "edited.host");
    await user.click(screen.getByRole("button", { name: /^connect$/i }));

    expect(mockConnect).toHaveBeenCalledWith(
      "db-admin",
      expect.objectContaining({ host: "edited.host" }),
    );
  });

  // AC-004, TC-001 - side-effect-contract (success toast reports the table count)
  it("should fire a success toast reporting the table count when the connect resolves", async () => {
    const user = userEvent.setup();
    mockConnect.mockResolvedValueOnce({
      tables: [
        { schema: null, name: "a" },
        { schema: null, name: "b" },
      ],
      views: [],
    });
    renderSettings();

    await user.click(screen.getByRole("button", { name: /^connect$/i }));

    await waitFor(() => {
      expect(mockToast.success).toHaveBeenCalledTimes(1);
    });
    expect(mockToast.success).toHaveBeenCalledWith(
      expect.stringMatching(/2 tables/i),
    );
  });

  // AC-005, TC-002 - side-effect-contract (error toast carries the backend message)
  it("should fire an error toast with the backend message when the connect rejects", async () => {
    const user = userEvent.setup();
    mockConnect.mockRejectedValueOnce(new Error("connection refused"));
    renderSettings();

    await user.click(screen.getByRole("button", { name: /^connect$/i }));

    await waitFor(() => {
      expect(mockToast.error).toHaveBeenCalledTimes(1);
    });
    expect(mockToast.error).toHaveBeenCalledWith(
      expect.stringMatching(/connection refused/i),
    );
    expect(mockToast.success).not.toHaveBeenCalled();
  });

  // E-1 - behavior (Connect disabled when host is empty)
  it("should disable Connect when the host is empty", async () => {
    const user = userEvent.setup();
    renderSettings();

    await user.clear(screen.getByRole("textbox", { name: /host/i }));

    expect(screen.getByRole("button", { name: /^connect$/i })).toBeDisabled();
  });

  // E-1 - behavior (Connect disabled when database is empty)
  it("should disable Connect when the database is empty", async () => {
    const user = userEvent.setup();
    renderSettings();

    await user.clear(screen.getByRole("textbox", { name: /database/i }));

    expect(screen.getByRole("button", { name: /^connect$/i })).toBeDisabled();
  });

  // E-1 - behavior (Connect disabled when user is empty)
  it("should disable Connect when the user is empty", async () => {
    const user = userEvent.setup();
    renderSettings();

    await user.clear(screen.getByRole("textbox", { name: /user/i }));

    expect(screen.getByRole("button", { name: /^connect$/i })).toBeDisabled();
  });

  // E-6 - behavior (non-database active node renders nothing)
  it("should render nothing when the active node is a table rather than a database", () => {
    renderSettings({ activeTabId: "tbl-accounts" });
    expect(screen.queryByRole("button", { name: /^connect$/i })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  // behavior (clicking Disconnect drops the connection -> Connect returns)
  it("should drop the connection and restore Connect when Disconnect is clicked", async () => {
    const user = userEvent.setup();
    renderSettings({ connected: true });

    await user.click(screen.getByRole("button", { name: /^disconnect$/i }));

    expect(
      screen.getByRole("button", { name: /^connect$/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^disconnect$/i })).toBeNull();
  });
});

describe("SettingsTab connect flow updates the sidebar", () => {
  // AC-004, TC-001 - behavior (sidebar tables replaced by fetched names)
  it("should reveal the fetched table names in the sidebar on a successful connect", async () => {
    // db-admin is restored expanded, so the sidebar row auto-connects on mount (no Connect click).
    mockConnect.mockResolvedValueOnce({
      tables: [
        { schema: null, name: "fetched_one" },
        { schema: null, name: "fetched_two" },
      ],
      views: [],
    });
    renderSettings({
      activeTabId: "db-admin",
      expanded: ["folder-staging", "db-admin"],
      children: <SidebarTree />,
    });

    expect(
      await screen.findByRole("treeitem", { name: "fetched_one" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("treeitem", { name: "fetched_two" }),
    ).toBeInTheDocument();
  });

  // AC-005, TC-002 - behavior (no tables revealed when the connect fails)
  it("should reveal no sidebar tables when the connect rejects", async () => {
    mockConnect.mockRejectedValueOnce(new Error("boom"));
    renderSettings({
      activeTabId: "db-admin",
      expanded: ["folder-staging", "db-admin"],
      children: <SidebarTree />,
    });

    await waitFor(() => {
      expect(mockToast.error).toHaveBeenCalled();
    });
    expect(
      screen.queryByRole("treeitem", { name: "accounts" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("treeitem", { name: "audit_log" }),
    ).not.toBeInTheDocument();
  });
});

const sqliteResult: QueryResult = {
  status: "success",
  timeMs: 0,
  rowCount: 0,
  columns: [],
  rows: [],
  message: "",
};

// A SQLite database node: engine + a single file path, no host/port/user/password.
// The form must render a "Database file" field and hide the network fields.
function sqliteNode(file: string): DatabaseNode {
  return {
    kind: "database",
    id: "db-local",
    name: "my_local_db",
    accentColor: null,
    readOnly: false,
    manualCommit: false,
    defaultSchema: null,
    engine: "sqlite",
    file,
    tables: [],
    views: [],
    sql: "",
    savedScripts: [],
    savedJsScripts: [],
    variables: [],
    result: sqliteResult,
  };
}

function renderSqliteSettings(file = "/Users/me/data/app.sqlite") {
  const tree: TreeNode[] = [sqliteNode(file)];
  return render(
    <WorkspaceProvider tree={tree} initialActiveTabId="db-local">
      <SettingsTab />
    </WorkspaceProvider>,
  );
}

describe("SettingsTab SQLite engine", () => {
  // TC-001, AC-002 - behavior (sqlite hides the network fields)
  it("should hide the host, port, user and password fields when the engine is sqlite", () => {
    renderSqliteSettings();
    expect(screen.queryByRole("textbox", { name: /host/i })).toBeNull();
    expect(screen.queryByRole("textbox", { name: /port/i })).toBeNull();
    expect(screen.queryByRole("textbox", { name: /user/i })).toBeNull();
    expect(screen.queryByLabelText("Password", { exact: true })).toBeNull();
  });

  // TC-001, AC-002 - behavior (sqlite form seeds the file path from the node)
  it("should seed the Database file field from the active sqlite node", () => {
    renderSqliteSettings("/var/db/app.sqlite");
    expect(screen.getByLabelText("Database file", { exact: true })).toHaveValue(
      "/var/db/app.sqlite",
    );
  });

  // TC-002, AC-002 - behavior (postgres engine keeps the network fields, no Database file)
  it("should show the network fields and no Database file field when the engine is postgres", () => {
    renderSettings();
    expect(screen.getByRole("textbox", { name: /host/i })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /port/i })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /user/i })).toBeInTheDocument();
    expect(
      screen.getByLabelText("Password", { exact: true }),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Database file", { exact: true }),
    ).toBeNull();
  });

  // TC-003, AC-003 - behavior (clearing then typing toggles the gate)
  it("should disable Connect after the file path is cleared and re-enable it after typing", async () => {
    const user = userEvent.setup();
    renderSqliteSettings("/Users/me/data/app.sqlite");

    const fileField = screen.getByLabelText("Database file", { exact: true });
    await user.clear(fileField);
    expect(screen.getByRole("button", { name: /^connect$/i })).toBeDisabled();

    await user.type(fileField, "/tmp/new.sqlite");
    expect(screen.getByRole("button", { name: /^connect$/i })).toBeEnabled();
  });

  // TC-003, AC-003 - behavior (Connect sends the sqlite file path to the backend)
  it("should invoke connectDatabase with the sqlite engine and file path when Connect is clicked", async () => {
    const user = userEvent.setup();
    mockConnect.mockResolvedValueOnce({ tables: [], views: [] });
    renderSqliteSettings("/Users/me/data/app.sqlite");

    await user.click(screen.getByRole("button", { name: /^connect$/i }));

    expect(mockConnect).toHaveBeenCalledWith(
      "db-local",
      expect.objectContaining({
        engine: "sqlite",
        file: "/Users/me/data/app.sqlite",
      }),
    );
  });
});

describe("SettingsTab accent color (TC-001, TC-002, TC-003)", () => {
  // scratch_db starts uncolored (accentColor null); admin_db starts red (#dc2626).
  function renderAccent(activeTabId: string) {
    return render(
      <WorkspaceProvider tree={fixtureTree} initialActiveTabId={activeTabId}>
        <SettingsTab />
      </WorkspaceProvider>,
    );
  }

  // AC-002, TC-001 - behavior (clicking Red sets the accent; Red becomes pressed, hex shows it)
  it("should set the accent to red and show the red hex when the Red swatch is clicked", async () => {
    const user = userEvent.setup();
    renderAccent("db-scratch");

    expect(screen.getByRole("button", { name: /^red$/i })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await user.click(screen.getByRole("button", { name: /^red$/i }));

    expect(screen.getByRole("button", { name: /^red$/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("textbox", { name: /hex/i })).toHaveValue(
      "#dc262650",
    );
  });

  // AC-002, TC-002 - behavior (an already-red database -> click None -> accent cleared)
  it("should clear the accent when None is clicked on an already-red database", async () => {
    const user = userEvent.setup();
    renderAccent("db-admin");

    // admin_db is seeded red.
    expect(screen.getByRole("button", { name: /^red$/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(screen.getByRole("button", { name: /^none$/i }));

    expect(screen.getByRole("button", { name: /^red$/i })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: /^none$/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  // AC-001, AC-002, TC-003 - behavior (typing a custom hex reflects in the control)
  it("should reflect a custom hex typed into the hex field", async () => {
    const user = userEvent.setup();
    renderAccent("db-scratch");

    const hex = screen.getByRole("textbox", { name: /hex/i });
    await user.clear(hex);
    await user.type(hex, "#0ea5e9");

    expect(screen.getByRole("textbox", { name: /hex/i })).toHaveValue(
      "#0ea5e9",
    );
  });
});

// A MongoDB database node: network fields PLUS an optional uri override.
function mongoNode(uri?: string): DatabaseNode {
  return {
    kind: "database",
    id: "db-mongo",
    name: "orders_mongo",
    accentColor: null,
    readOnly: false,
    manualCommit: false,
    defaultSchema: null,
    engine: "mongodb",
    host: "localhost",
    port: 27017,
    database: "shop",
    user: "app_user",
    password: "m0ngo-pw",
    ...(uri !== undefined ? { uri } : {}),
    tables: [],
    views: [],
    sql: "",
    savedScripts: [],
    savedJsScripts: [],
    variables: [],
    result: sqliteResult,
  };
}

function renderMongoSettings(uri?: string) {
  const tree: TreeNode[] = [mongoNode(uri)];
  return render(
    <WorkspaceProvider tree={tree} initialActiveTabId="db-mongo">
      <SettingsTab />
    </WorkspaceProvider>,
  );
}

describe("SettingsTab MongoDB engine (TC-001, TC-002)", () => {
  // TC-001, AC-001/AC-002 - behavior (mongo shows network fields + a Connection string field)
  it("should show host/port/database/user/password plus a Connection string field when the engine is mongodb", () => {
    renderMongoSettings();
    expect(screen.getByRole("textbox", { name: /host/i })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /port/i })).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: /database/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /user/i })).toBeInTheDocument();
    expect(
      screen.getByLabelText("Password", { exact: true }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: /connection string/i }),
    ).toBeInTheDocument();
  });

  // TC-002, AC-003 - behavior (host+database set -> Connect enabled even with an empty uri)
  it("should enable Connect when host and database are set and the uri is empty", () => {
    renderMongoSettings();
    expect(screen.getByRole("button", { name: /^connect$/i })).toBeEnabled();
  });

  // TC-002, AC-003 - behavior (empty host AND empty uri -> Connect disabled)
  it("should disable Connect when both host and uri are empty", async () => {
    const user = userEvent.setup();
    renderMongoSettings();

    await user.clear(screen.getByRole("textbox", { name: /host/i }));

    expect(screen.getByRole("button", { name: /^connect$/i })).toBeDisabled();
  });

  // TC-002, AC-003 - behavior (a uri alone enables Connect even with no host)
  it("should enable Connect when only the uri is set", async () => {
    const user = userEvent.setup();
    renderMongoSettings();

    await user.clear(screen.getByRole("textbox", { name: /host/i }));
    await user.clear(screen.getByRole("textbox", { name: /database/i }));
    await user.type(
      screen.getByRole("textbox", { name: /connection string/i }),
      "mongodb://h/db",
    );

    expect(screen.getByRole("button", { name: /^connect$/i })).toBeEnabled();
  });

  // TC-002, AC-002 - behavior (Connect sends the mongodb engine + fields + uri to the backend)
  it("should invoke connectDatabase with the mongodb engine and its fields when Connect is clicked", async () => {
    const user = userEvent.setup();
    mockConnect.mockResolvedValueOnce({
      tables: [{ schema: null, name: "users" }],
      views: [],
    });
    renderMongoSettings("mongodb://app_user:m0ngo-pw@localhost:27017/shop");

    await user.click(screen.getByRole("button", { name: /^connect$/i }));

    expect(mockConnect).toHaveBeenCalledWith(
      "db-mongo",
      expect.objectContaining({
        engine: "mongodb",
        host: "localhost",
        port: 27017,
        database: "shop",
        user: "app_user",
        password: "m0ngo-pw",
        uri: "mongodb://app_user:m0ngo-pw@localhost:27017/shop",
      }),
    );
  });
});

// A SQL Server database node: the same network shape as Postgres/MySQL (no extra field).
function sqlserverNode(): DatabaseNode {
  return {
    kind: "database",
    id: "db-mssql",
    name: "playground_mssql",
    accentColor: null,
    readOnly: false,
    manualCommit: false,
    defaultSchema: null,
    engine: "sqlserver",
    host: "localhost",
    port: 1433,
    database: "playground",
    user: "sa",
    password: "Passw0rd!",
    tables: [],
    views: [],
    sql: "",
    savedScripts: [],
    savedJsScripts: [],
    variables: [],
    result: sqliteResult,
  };
}

function renderMssqlSettings() {
  const tree: TreeNode[] = [sqlserverNode()];
  return render(
    <WorkspaceProvider tree={tree} initialActiveTabId="db-mssql">
      <SettingsTab />
    </WorkspaceProvider>,
  );
}

describe("SettingsTab SQL Server engine (TC-001)", () => {
  // TC-001, AC-002 - behavior (empty user -> Connect disabled, like the other network engines)
  it("should disable Connect when the user is empty", async () => {
    const user = userEvent.setup();
    renderMssqlSettings();
    await user.clear(screen.getByRole("textbox", { name: /user/i }));
    expect(screen.getByRole("button", { name: /^connect$/i })).toBeDisabled();
  });

  // TC-001, AC-002 - behavior (Connect sends the sqlserver engine + network fields to the backend)
  it("should invoke connectDatabase with the sqlserver engine and its fields when Connect is clicked", async () => {
    const user = userEvent.setup();
    mockConnect.mockResolvedValueOnce({
      tables: [{ schema: "dbo", name: "users" }],
      views: [],
    });
    renderMssqlSettings();

    await user.click(screen.getByRole("button", { name: /^connect$/i }));

    expect(mockConnect).toHaveBeenCalledWith(
      "db-mssql",
      expect.objectContaining({
        engine: "sqlserver",
        host: "localhost",
        port: 1433,
        database: "playground",
        user: "sa",
        password: "Passw0rd!",
      }),
    );
  });
});

// A DynamoDB database node: the AWS shape (region + keys + optional session token/endpoint), NOT
// the network host/port/user/password shape.
function dynamoNode(overrides?: {
  region?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  sessionToken?: string;
  endpoint?: string;
}): DatabaseNode {
  return {
    kind: "database",
    id: "db-dynamo",
    name: "prod_dynamo_euw1",
    accentColor: null,
    readOnly: false,
    manualCommit: false,
    defaultSchema: null,
    engine: "dynamodb",
    region: overrides?.region ?? "eu-west-1",
    accessKeyId: overrides?.accessKeyId ?? "AKIA",
    secretAccessKey: overrides?.secretAccessKey ?? "shh",
    ...(overrides?.sessionToken !== undefined
      ? { sessionToken: overrides.sessionToken }
      : {}),
    ...(overrides?.endpoint !== undefined
      ? { endpoint: overrides.endpoint }
      : {}),
    tables: [],
    views: [],
    sql: "",
    savedScripts: [],
    savedJsScripts: [],
    variables: [],
    result: sqliteResult,
  };
}

function renderDynamoSettings(overrides?: Parameters<typeof dynamoNode>[0]) {
  const tree: TreeNode[] = [dynamoNode(overrides)];
  return render(
    <WorkspaceProvider tree={tree} initialActiveTabId="db-dynamo">
      <SettingsTab />
    </WorkspaceProvider>,
  );
}

describe("SettingsTab DynamoDB engine (TC-001, TC-013)", () => {
  // TC-001, AC-002 - behavior (dynamo shows the AWS field group, not the network fields)
  it("should show region/access key/secret key/session token/endpoint for a dynamodb node", () => {
    renderDynamoSettings();
    expect(
      screen.getByRole("textbox", { name: /region/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: /access key id/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Secret access key", { exact: true }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: /session token/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: /endpoint/i }),
    ).toBeInTheDocument();
  });

  // TC-001, AC-002 - behavior (dynamo hides the network host/port/user + the mongo/sqlite fields)
  it("should hide host/port/user/connection-string/file fields for a dynamodb node", () => {
    renderDynamoSettings();
    expect(screen.queryByRole("textbox", { name: /host/i })).toBeNull();
    expect(screen.queryByRole("textbox", { name: /port/i })).toBeNull();
    expect(screen.queryByRole("textbox", { name: /^user$/i })).toBeNull();
    expect(
      screen.queryByRole("textbox", { name: /connection string/i }),
    ).toBeNull();
    expect(
      screen.queryByLabelText("Database file", { exact: true }),
    ).toBeNull();
  });

  // TC-013, AC-002, AC-017 - behavior (manual commit + default schema are N/A for dynamo, hidden)
  it("should hide the Manual commit and Default schema controls for a dynamodb node", () => {
    renderDynamoSettings();
    expect(screen.queryByRole("switch", { name: /manual commit/i })).toBeNull();
    expect(
      screen.queryByRole("combobox", { name: /default schema/i }),
    ).toBeNull();
  });

  // TC-001, AC-002 - behavior (region set -> Connect enabled even with blank keys)
  it("should enable Connect when the region is set even with blank keys", () => {
    renderDynamoSettings({ accessKeyId: "", secretAccessKey: "" });
    expect(screen.getByRole("button", { name: /^connect$/i })).toBeEnabled();
  });

  // TC-001, AC-002 - behavior (empty region -> Connect disabled)
  it("should disable Connect when the region is empty", async () => {
    const user = userEvent.setup();
    renderDynamoSettings();
    await user.clear(screen.getByRole("textbox", { name: /region/i }));
    expect(screen.getByRole("button", { name: /^connect$/i })).toBeDisabled();
  });

  // TC-001, AC-003 - behavior (Connect sends the dynamodb engine + region + keys + endpoint)
  it("should invoke connectDatabase with the dynamodb engine and its fields when Connect is clicked", async () => {
    const user = userEvent.setup();
    mockConnect.mockResolvedValueOnce({
      tables: [{ schema: null, name: "users" }],
      views: [],
    });
    renderDynamoSettings({ endpoint: "http://localhost:8009" });

    await user.click(screen.getByRole("button", { name: /^connect$/i }));

    expect(mockConnect).toHaveBeenCalledWith(
      "db-dynamo",
      expect.objectContaining({
        engine: "dynamodb",
        region: "eu-west-1",
        accessKeyId: "AKIA",
        secretAccessKey: "shh",
        endpoint: "http://localhost:8009",
      }),
    );
  });

  // TC-001, AC-005 - behavior (blank optional keys/token/endpoint are omitted from the config)
  it("should omit blank session token and endpoint from the sent config", async () => {
    const user = userEvent.setup();
    mockConnect.mockResolvedValueOnce({ tables: [], views: [] });
    renderDynamoSettings();

    await user.click(screen.getByRole("button", { name: /^connect$/i }));

    const sent = mockConnect.mock.calls[0][1];
    expect(sent).not.toHaveProperty("sessionToken");
    expect(sent).not.toHaveProperty("endpoint");
  });
});
