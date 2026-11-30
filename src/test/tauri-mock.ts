import { vi } from "vitest";
import type { TableRows } from "@/lib/workspace/model";

// A whole-module stand-in for `@/lib/tauri` (the native boundary) with inert, resolving defaults, for
// full-app tests that mount every surface (tree, live table, SQL tab) at once. Kept free of component
// imports so a `vi.mock("@/lib/tauri", ...)` factory can import it without a mock cycle.
//
//   vi.mock("@/lib/tauri", async () => (await import("@/test/tauri-mock")).createTauriMock());

export const USERS_ROWS: TableRows = {
  columns: [
    { name: "id", dataType: "int4", nullable: false, isPrimaryKey: true },
    { name: "name", dataType: "text", nullable: true, isPrimaryKey: false },
  ],
  rows: [
    ["1", "Ada"],
    ["2", "Linus"],
  ],
  primaryKey: "id",
};

export function createTauriMock() {
  return {
    greet: vi.fn(() => Promise.resolve("")),
    connectDatabase: vi.fn(() => Promise.resolve({ tables: [], views: [] })),
    disconnectDatabase: vi.fn(() => Promise.resolve()),
    fetchSchema: vi.fn(() => Promise.resolve([])),
    fetchTableStructure: vi.fn(() =>
      Promise.resolve({
        columns: [],
        indexes: [],
        foreignKeys: [],
        constraints: [],
      }),
    ),
    fetchDatabaseObjects: vi.fn(() => Promise.resolve([])),
    fetchTable: vi.fn(() => Promise.resolve(USERS_ROWS)),
    countTable: vi.fn(() => Promise.resolve(USERS_ROWS.rows.length)),
    applyRowMutations: vi.fn(() => Promise.resolve(0)),
    executeSql: vi.fn(() => Promise.resolve([])),
    cancelQuery: vi.fn(() => Promise.resolve()),
    executeMongo: vi.fn(() => Promise.resolve([])),
    cancelConnect: vi.fn(() => Promise.resolve()),
    beginTransaction: vi.fn(() => Promise.resolve()),
    commitTransaction: vi.fn(() => Promise.resolve()),
    rollbackTransaction: vi.fn(() => Promise.resolve()),
    transactionState: vi.fn(() => Promise.resolve(false)),
    estimateBackupRows: vi.fn(() => Promise.resolve(0)),
    backupDatabase: vi.fn(() =>
      Promise.resolve({ path: "/tmp/x.sql", bytes: 1, ms: 1 }),
    ),
  };
}
