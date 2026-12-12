import type { Decorator } from "@storybook/react-vite";
import { mockIPC } from "@tauri-apps/api/mocks";
import { type ComponentProps, useEffect, useRef } from "react";
import {
  adminDb,
  appDb,
  fixtureConsoleLines,
  fixtureTree,
} from "@/components/workspace/__tests__/fixtures";
import {
  useWorkspace,
  WorkspaceProvider,
} from "@/components/workspace/workspace-context";
import type { LogStream } from "@/lib/logging/log-stream";
import type { QueryOutcome } from "@/lib/tauri";
import {
  type ConnectCatalog,
  type ConnectionStatus,
  connectionOf,
  type DatabaseNode,
  type DatabaseObject,
  type ObjectKind,
  type TableRows,
  type TableSchema,
  type TableStructure,
  type TreeNode,
} from "@/lib/workspace/model";

export { adminDb, appDb, fixtureTree };

export const STORY_TABLE_ROWS: TableRows = {
  columns: [
    { name: "id", dataType: "int4", nullable: false, isPrimaryKey: true },
    { name: "name", dataType: "text", nullable: false, isPrimaryKey: false },
    { name: "email", dataType: "text", nullable: true, isPrimaryKey: false },
    { name: "team_id", dataType: "int4", nullable: true, isPrimaryKey: false },
    {
      name: "is_admin",
      dataType: "bool",
      nullable: false,
      isPrimaryKey: false,
    },
    {
      name: "created_at",
      dataType: "timestamptz",
      nullable: false,
      isPrimaryKey: false,
    },
  ],
  rows: [
    ["1", "Ada", "ada@example.com", "10", "true", "2026-01-04 09:12:00+00"],
    [
      "2",
      "Linus",
      "linus@example.com",
      "10",
      "false",
      "2026-02-11 14:40:00+00",
    ],
    ["3", "Grace", null, "20", "false", "2026-03-19 08:05:00+00"],
    [
      "4",
      "Barbara",
      "barbara@example.com",
      null,
      "true",
      "2026-04-02 17:30:00+00",
    ],
    ["5", "Ken", "ken@example.com", "20", "false", "2026-05-23 11:55:00+00"],
  ],
  primaryKey: "id",
};

export const STORY_GRID_COLUMNS = STORY_TABLE_ROWS.columns.map(
  (column) => column.name,
);

export const STORY_GRID_COLUMN_META = Object.fromEntries(
  STORY_TABLE_ROWS.columns.map((column) => [
    column.name,
    {
      dataType: column.dataType,
      nullable: column.nullable,
      isPrimaryKey: column.isPrimaryKey,
      isForeignKey: column.name === "team_id",
    },
  ]),
);

export const STORY_GRID_COLUMN_TYPES: Record<string, string> =
  Object.fromEntries(
    STORY_TABLE_ROWS.columns.map((column) => [column.name, column.dataType]),
  );

export const STORY_STRUCTURE: TableStructure = {
  columns: STORY_TABLE_ROWS.columns.map((column, index) => ({
    name: column.name,
    dataType: column.dataType,
    nullable: column.nullable,
    isPrimaryKey: column.isPrimaryKey,
    defaultValue:
      column.name === "id"
        ? "nextval('users_id_seq'::regclass)"
        : column.name === "created_at"
          ? "now()"
          : null,
    ordinal: index + 1,
  })),
  indexes: [
    { name: "users_pkey", columns: ["id"], isUnique: true, isPrimary: true },
    {
      name: "users_email_key",
      columns: ["email"],
      isUnique: true,
      isPrimary: false,
    },
    {
      name: "users_team_created_idx",
      columns: ["team_id", "created_at"],
      isUnique: false,
      isPrimary: false,
    },
  ],
  foreignKeys: [
    {
      name: "users_team_id_fkey",
      columns: ["team_id"],
      referencedTable: "teams",
      referencedSchema: null,
      referencedColumns: ["id"],
    },
  ],
  constraints: [
    { name: "users_email_key", kind: "unique", definition: null },
    {
      name: "users_name_check",
      kind: "check",
      definition: "CHECK ((length(name) > 0))",
    },
  ],
};

export const STORY_SCHEMA: TableSchema[] = [
  {
    schema: null,
    name: "users",
    columns: STORY_TABLE_ROWS.columns.map((column) => ({
      name: column.name,
      dataType: column.dataType,
    })),
  },
  {
    schema: null,
    name: "orders",
    columns: [
      { name: "id", dataType: "int4" },
      { name: "user_id", dataType: "int4" },
      { name: "amount", dataType: "numeric" },
    ],
  },
];

export const STORY_CATALOG: ConnectCatalog = {
  tables: [
    { schema: null, name: "users" },
    { schema: null, name: "orders" },
    { schema: null, name: "empty_audit" },
  ],
  views: [{ schema: null, name: "active_users" }],
};

export const STORY_OBJECTS: Record<ObjectKind, DatabaseObject[]> = {
  function: [
    {
      schema: "public",
      name: "user_count",
      definition:
        "CREATE OR REPLACE FUNCTION public.user_count()\n RETURNS bigint\n LANGUAGE sql\nAS $function$\n  SELECT count(*) FROM users\n$function$",
    },
    {
      schema: "public",
      name: "touch_updated_at",
      definition:
        "CREATE OR REPLACE FUNCTION public.touch_updated_at()\n RETURNS trigger\n LANGUAGE plpgsql\nAS $function$\nBEGIN\n  NEW.updated_at := now();\n  RETURN NEW;\nEND\n$function$",
    },
  ],
  procedure: [
    {
      schema: "public",
      name: "archive_orders",
      definition:
        "CREATE OR REPLACE PROCEDURE public.archive_orders(cutoff date)\n LANGUAGE sql\nAS $procedure$\n  DELETE FROM orders WHERE created_at < cutoff\n$procedure$",
    },
  ],
  trigger: [
    {
      schema: "public",
      name: "users_touch",
      definition:
        "CREATE TRIGGER users_touch BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION touch_updated_at()",
    },
  ],
  sequence: [
    {
      schema: "public",
      name: "users_id_seq",
      definition:
        "CREATE SEQUENCE public.users_id_seq AS integer START WITH 1 INCREMENT BY 1",
    },
  ],
};

export const STORY_OUTCOMES: QueryOutcome[] = [
  {
    statement: "SELECT id, name, email FROM users",
    columns: ["id", "name", "email"],
    rows: STORY_TABLE_ROWS.rows.map((row) => row.slice(0, 3)),
    columnTypes: ["int4", "text", "text"],
    rowsAffected: 0,
    returnsRows: true,
    message: "SELECT 5",
  },
];

type IpcPayload = Record<string, unknown>;

export type StoryIpc = Partial<
  Record<string, (payload: IpcPayload) => unknown>
>;

const DEFAULT_IPC: StoryIpc = {
  log_message: (payload) => {
    console.info(`[${String(payload.level)}] ${String(payload.message)}`);
    return null;
  },
  connect_database: () => STORY_CATALOG,
  fetch_schema: () => STORY_SCHEMA,
  fetch_table_structure: () => STORY_STRUCTURE,
  fetch_database_objects: (payload) =>
    STORY_OBJECTS[payload.kind as ObjectKind] ?? [],
  fetch_table: (payload) =>
    payload.table === "empty_audit"
      ? { ...STORY_TABLE_ROWS, rows: [] }
      : STORY_TABLE_ROWS,
  count_table: (payload) =>
    payload.table === "empty_audit" ? 0 : STORY_TABLE_ROWS.rows.length,
  apply_mutations: () => 0,
  execute_sql: () => STORY_OUTCOMES,
  execute_mongo: () => STORY_OUTCOMES,
  transaction_state: () => false,
  estimate_backup_rows: () => 0,
  backup_database: () => ({ path: "C:/backups/app.sql", bytes: 2048, ms: 12 }),
};

export function installStoryIpc(overrides: StoryIpc = {}) {
  const handlers: StoryIpc = { ...DEFAULT_IPC, ...overrides };
  mockIPC((cmd, payload) => {
    const handler = handlers[cmd];
    return handler ? handler((payload ?? {}) as IpcPayload) : null;
  });
}

export const pending = () => new Promise<never>(() => {});

export const failWith = (message: string) => () => {
  throw message;
};

export const STORY_LOG_LINES: { raw: string; level: number }[] = [
  { raw: "[2026-12-12T09:00:00Z][INFO] app: frontend boot", level: 3 },
  {
    raw: "[2026-12-12T09:00:01Z][INFO] tree: connect database_id=db-app",
    level: 3,
  },
  {
    raw: "[2026-12-12T09:00:02Z][DEBUG] table: fetch page table_id=tbl-users offset=0",
    level: 2,
  },
  {
    raw: "[2026-12-12T09:00:04Z][WARN] sql: run blocked database_id=db-admin reason=read-only",
    level: 4,
  },
  {
    raw: "[2026-12-12T09:00:07Z][ERROR] db: connect failed database_id=db-scratch: connection refused",
    level: 5,
  },
];

export function storyLogStream(lines = STORY_LOG_LINES): LogStream {
  return {
    subscribe: (onLine) => {
      for (const line of lines) {
        onLine(line.raw, line.level);
      }
      return Promise.resolve(() => {});
    },
  };
}

export const connectedTo = (
  ...databases: DatabaseNode[]
): {
  initialConnections: [string, ReturnType<typeof connectionOf>][];
  initialConnectionStatus: [string, ConnectionStatus][];
} => ({
  initialConnections: databases.map((db) => [db.id, connectionOf(db)]),
  initialConnectionStatus: databases.map((db) => [db.id, "connected"]),
});

export const readOnlyAppDb: DatabaseNode = { ...appDb, readOnly: true };

export const manualCommitAppDb: DatabaseNode = { ...appDb, manualCommit: true };

export const mongoDb: DatabaseNode = {
  kind: "database",
  id: "db-mongo",
  name: "events",
  engine: "mongodb",
  host: "localhost",
  port: 27017,
  database: "events",
  user: "",
  password: "",
  tables: [
    {
      kind: "table",
      id: "db-mongo::::sessions",
      name: "sessions",
      schema: null,
      columns: [],
      rows: [],
    },
  ],
  views: [],
  sql: "",
  savedScripts: [{ name: "recent", sql: 'db.sessions.find({"active":true})' }],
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
  accentColor: "#16a34a80",
  readOnly: false,
  manualCommit: false,
  defaultSchema: null,
};

export function withDatabase(
  database: DatabaseNode,
  tree: TreeNode[] = fixtureTree,
): TreeNode[] {
  return tree.map((node) => {
    if (node.id === database.id) {
      return database;
    }
    if (node.kind === "folder") {
      return { ...node, children: withDatabase(database, node.children) };
    }
    return node;
  });
}

type WorkspaceProps = Omit<
  ComponentProps<typeof WorkspaceProvider>,
  "children"
>;

export const withWorkspace =
  (props: WorkspaceProps = {}): Decorator =>
  (Story) => (
    <WorkspaceProvider
      tree={fixtureTree}
      consoleLines={fixtureConsoleLines}
      {...props}
    >
      <Story />
    </WorkspaceProvider>
  );

export const withFrame =
  (className: string): Decorator =>
  (Story) => (
    <div className={className}>
      <Story />
    </div>
  );

type Workspace = ReturnType<typeof useWorkspace>;

export function RunOnMount({ run }: { run: (workspace: Workspace) => void }) {
  const workspace = useWorkspace();
  const hasRun = useRef(false);
  useEffect(() => {
    if (hasRun.current) {
      return;
    }
    hasRun.current = true;
    run(workspace);
  });
  return null;
}
