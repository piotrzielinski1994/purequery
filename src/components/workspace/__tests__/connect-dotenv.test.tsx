import { save } from "@tauri-apps/plugin-dialog";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  dbJson,
  findRow,
  menuItem,
  renderWorkspace,
  workspaceFiles,
} from "@/components/workspace/__tests__/dotenv-harness";
import { __resetInFlightConnects } from "@/components/workspace/use-connection";
import {
  backupDatabase,
  connectDatabase,
  estimateBackupRows,
} from "@/lib/tauri";
import type { FileMap } from "@/lib/workspace/disk-format";
import { clearLogLines, linesMatching } from "@/test/log-capture";

vi.mock("@/lib/tauri", async () =>
  (await import("@/test/tauri-mock")).createTauriMock(),
);

vi.mock("@tauri-apps/plugin-dialog", () => ({
  save: vi.fn(() => Promise.resolve("/tmp/orders.sql")),
  open: vi.fn(),
}));

vi.mock("sonner", () => ({
  Toaster: () => null,
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
    dismiss: vi.fn(),
  }),
}));

vi.mock("@/lib/logging/log", async () =>
  (await import("@/test/log-capture")).createLogModuleMock(),
);

const mockConnect = vi.mocked(connectDatabase);

const TOKEN_DB = dbJson({
  id: "db-orders",
  name: "orders",
  host: "{{process.env.H}}",
  user: "app_{{ process.env.ENV }}",
  password: "{{process.env.P}}",
});

const ENV_TEXT = "H=db.prod\nENV=prod\nP=S3CR3T";

const RESOLVED = {
  engine: "postgres",
  host: "db.prod",
  port: 5432,
  database: "app",
  user: "app_prod",
  password: "S3CR3T",
};

const MISSING_DB = dbJson({
  id: "db-orders",
  name: "orders",
  host: "{{process.env.NOPE2}}",
  password: "{{process.env.NOPE}}",
});

async function rowMenu(name: string, item: RegExp) {
  fireEvent.contextMenu(await findRow(name));
  fireEvent.click(menuItem(item));
}

function tokenWorkspace(extra: FileMap = {}, settings = {}) {
  return renderWorkspace({
    files: { ".env": ENV_TEXT, "orders.db.json": TOKEN_DB, ...extra },
    settings,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  clearLogLines();
  __resetInFlightConnects();
});

describe("connect resolves .env tokens (AC-003)", () => {
  // AC-003, TC-005 - side-effect-contract (the resolved config is what crosses the Tauri boundary)
  it("should send the resolved host, user and password to connect_database if Connect is picked on a token database", async () => {
    tokenWorkspace();

    await rowMenu("orders", /^connect$/i);

    await waitFor(() =>
      expect(mockConnect).toHaveBeenCalledWith(
        "db-orders",
        expect.objectContaining(RESOLVED),
      ),
    );
  });

  // AC-003, TC-007 - side-effect-contract
  it("should send the resolved config if the database row is expanded", async () => {
    const user = userEvent.setup();
    tokenWorkspace();

    await findRow("orders");
    await user.click(
      screen.getByRole("button", { name: "Toggle orders tables" }),
    );

    await waitFor(() =>
      expect(mockConnect).toHaveBeenCalledWith(
        "db-orders",
        expect.objectContaining(RESOLVED),
      ),
    );
  });

  // AC-003, TC-007 - side-effect-contract
  it("should send the resolved config if the database card auto-connects", async () => {
    tokenWorkspace({}, { openTabIds: ["db-orders"], activeTabId: "db-orders" });

    await waitFor(() =>
      expect(mockConnect).toHaveBeenCalledWith(
        "db-orders",
        expect.objectContaining(RESOLVED),
      ),
    );
  });
});

describe("connect blocked by undefined .env keys (AC-004)", () => {
  // AC-004, TC-009 - behavior
  it("should not connect, show the error status, a sticky warning toast and one warn line if tokens name undefined keys", async () => {
    renderWorkspace({
      files: { ".env": "OTHER=1", "orders.db.json": MISSING_DB },
    });

    await rowMenu("orders", /^connect$/i);

    await waitFor(() =>
      expect(toast.warning).toHaveBeenCalledWith(
        "Undefined .env key(s): NOPE2, NOPE",
        expect.objectContaining({ duration: Number.POSITIVE_INFINITY }),
      ),
    );
    expect(mockConnect).not.toHaveBeenCalled();
    expect(
      screen.getByRole("img", { name: "orders error" }),
    ).toBeInTheDocument();
    expect(
      linesMatching(
        /^tree: connect blocked missing_env=2 database_id=db-orders$/,
        "warn",
      ),
    ).toHaveLength(1);
  });
});

describe("port token (AC-005)", () => {
  const portDb = dbJson({
    id: "db-orders",
    name: "orders",
    port: "{{process.env.PORT}}",
  });

  // AC-005, TC-011 - side-effect-contract
  it("should send the port as a number if the port token resolves inside 1..65535", async () => {
    renderWorkspace({
      files: { ".env": "PORT=5433", "orders.db.json": portDb },
    });

    await rowMenu("orders", /^connect$/i);

    await waitFor(() =>
      expect(mockConnect).toHaveBeenCalledWith(
        "db-orders",
        expect.objectContaining({ port: 5433 }),
      ),
    );
  });

  // AC-005, TC-011 - behavior
  it("should block the connect with the port toast and an invalid_port warn line if the port token resolves outside 1..65535", async () => {
    renderWorkspace({
      files: { ".env": "PORT=65536", "orders.db.json": portDb },
    });

    await rowMenu("orders", /^connect$/i);

    await waitFor(() =>
      expect(toast.warning).toHaveBeenCalledWith(
        "Port must resolve to a number from 1 to 65535",
        expect.anything(),
      ),
    );
    expect(mockConnect).not.toHaveBeenCalled();
    expect(
      linesMatching(
        /^tree: connect blocked invalid_port database_id=db-orders$/,
        "warn",
      ),
    ).toHaveLength(1);
  });
});

describe("tokens stay unresolved on disk (AC-006)", () => {
  // AC-006, TC-013, TC-014 - behavior (persisted data)
  it("should keep the tokens in the .db.json and never write the secret if the database connects and backs up", async () => {
    const written: string[] = [];
    const user = userEvent.setup();
    const { workspaces, store } = renderWorkspace({
      files: {
        ".env": `${ENV_TEXT}\nPORT=5433`,
        "orders.db.json": dbJson({
          id: "db-orders",
          name: "orders",
          host: "{{process.env.H}}",
          port: "{{process.env.PORT}}",
          password: "{{process.env.P}}",
        }),
      },
      wrapFs: (fs) => ({
        ...fs,
        writeWorkspace: (path, files) => {
          written.push(JSON.stringify(files));
          return fs.writeWorkspace(path, files);
        },
      }),
    });

    await rowMenu("orders", /^connect$/i);
    await screen.findByRole("img", { name: "orders connected" });
    await rowMenu("orders", /^backup/i);
    await waitFor(() => expect(backupDatabase).toHaveBeenCalledTimes(1));
    const tree = screen.getByRole("tree", { name: /navigator/i });
    await user.pointer({ keys: "[MouseRight>]", target: tree });
    await user.click(
      await screen.findByRole("menuitem", { name: /new database/i }),
    );

    await waitFor(() =>
      expect(
        Object.keys(workspaceFiles(workspaces)).filter((path) =>
          path.endsWith(".db.json"),
        ),
      ).toHaveLength(2),
    );
    expect(
      JSON.parse(workspaceFiles(workspaces)["orders.db.json"]),
    ).toMatchObject({
      host: "{{process.env.H}}",
      port: "{{process.env.PORT}}",
      password: "{{process.env.P}}",
    });
    expect(written.join("\n")).not.toContain("S3CR3T");
    expect(JSON.stringify(await store.load())).not.toContain("S3CR3T");
  });
});

describe("backup resolves .env tokens (AC-003, AC-004)", () => {
  // AC-003, TC-008 - side-effect-contract
  it("should send the resolved config to estimate_backup_rows and backup_database if Backup is picked on a token database", async () => {
    tokenWorkspace();

    await rowMenu("orders", /^backup/i);

    await waitFor(() => expect(backupDatabase).toHaveBeenCalledTimes(1));
    expect(estimateBackupRows).toHaveBeenCalledWith(
      expect.objectContaining(RESOLVED),
    );
    expect(backupDatabase).toHaveBeenCalledWith(
      expect.objectContaining(RESOLVED),
      "/tmp/orders.sql",
    );
  });

  // AC-004, TC-010 - behavior
  it("should not estimate, open the dialog or back up and should warn once if tokens name undefined keys", async () => {
    renderWorkspace({
      files: { ".env": "OTHER=1", "orders.db.json": MISSING_DB },
    });

    await rowMenu("orders", /^backup/i);

    await waitFor(() =>
      expect(toast.warning).toHaveBeenCalledWith(
        "Undefined .env key(s): NOPE2, NOPE",
        expect.objectContaining({ duration: Number.POSITIVE_INFINITY }),
      ),
    );
    expect(estimateBackupRows).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(backupDatabase).not.toHaveBeenCalled();
    expect(
      linesMatching(
        /^backup: blocked missing_env=2 database_id=db-orders$/,
        "warn",
      ),
    ).toHaveLength(1);
  });
});

describe("open connection vs .env edits (AC-013)", () => {
  // AC-013, TC-027, TC-020 - side-effect-contract
  it("should keep the open connection after a root .env edit and send the new value on the next connect", async () => {
    const user = userEvent.setup();
    tokenWorkspace();

    await rowMenu("orders", /^connect$/i);
    await screen.findByRole("img", { name: "orders connected" });

    fireEvent.keyDown(window, { key: ",", ctrlKey: true });
    await user.click(await screen.findByRole("tab", { name: /^env$/i }));
    const heading = await screen.findByRole("heading", {
      name: "Workspace .env",
    });
    const section = (heading.closest("section") ??
      heading.parentElement) as HTMLElement;
    const value = within(section).getByDisplayValue("S3CR3T");
    await user.clear(value);
    await user.type(value, "N3W");
    await user.click(within(section).getByRole("button", { name: /^save$/i }));
    await waitFor(() =>
      expect(
        within(section).getByRole("button", { name: /^save$/i }),
      ).toBeDisabled(),
    );

    expect(mockConnect).toHaveBeenCalledTimes(1);

    await rowMenu("orders", /^disconnect$/i);
    await rowMenu("orders", /^connect$/i);

    await waitFor(() => expect(mockConnect).toHaveBeenCalledTimes(2));
    expect(mockConnect).toHaveBeenLastCalledWith(
      "db-orders",
      expect.objectContaining({ password: "N3W" }),
    );
  });
});
