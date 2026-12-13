export type DbEngine =
  | "postgres"
  | "mysql"
  | "sqlite"
  | "mongodb"
  | "sqlserver"
  | "dynamodb";

export type NetworkEngine = "postgres" | "mysql" | "sqlserver";

export type NetworkConnection = {
  engine: NetworkEngine;
  host: string;
  port: number | string;
  database: string;
  user: string;
  password: string;
};

export type SqliteConnection = {
  engine: "sqlite";
  file: string;
};

// MongoDB carries the same host/port/database/user/password as the SQL network engines, PLUS an
// optional `uri` that, when non-empty, overrides the discrete fields at connect time (replica
// sets / Atlas / mongodb+srv). It is NOT a NetworkEngine because the uri field is mongo-only.
export type MongoConnection = {
  engine: "mongodb";
  host: string;
  port: number | string;
  database: string;
  user: string;
  password: string;
  uri?: string;
};

// DynamoDB carries an AWS shape, not a host/port/user/password one, so it is NOT a NetworkEngine.
// Empty accessKeyId/secretAccessKey -> the default AWS credential chain (env / ~/.aws); a non-empty
// endpoint overrides the regional endpoint (dynamodb-local). Region is always required.
export type DynamoConnection = {
  engine: "dynamodb";
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  endpoint?: string;
};

export type ConnectionConfig =
  | NetworkConnection
  | SqliteConnection
  | MongoConnection
  | DynamoConnection;

export type ConnectionStatus = "idle" | "connecting" | "connected" | "error";

export type TableColumn = {
  name: string;
  dataType: string;
  nullable: boolean;
  isPrimaryKey: boolean;
};

export type TableRows = {
  columns: TableColumn[];
  rows: (string | null)[][];
  primaryKey: string | null;
  // DynamoDB opaque paging token for the next page (its `LastEvaluatedKey`). Absent for the
  // offset-paged SQL/Mongo engines. Present-and-non-null means a "Load more" page is available.
  nextToken?: string | null;
};

export type Sort = {
  column: string;
  descending: boolean;
};

export type SchemaColumn = { name: string; dataType: string };

// `schema` is the owning Postgres schema (so autocomplete disambiguates same-named tables across
// schemas); null for MySQL/SQLite, which have no schema level.
export type TableSchema = {
  schema: string | null;
  name: string;
  columns: SchemaColumn[];
};

// A table as returned by the catalog on connect. Postgres carries its owning schema; MySQL/SQLite
// have no schema level (`schema: null`).
export type TableRef = { schema: string | null; name: string };

export type ResultColumn = { name: string; type: string };

export type QueryResult = {
  status: "success" | "error";
  timeMs: number;
  rowCount: number;
  columns: ResultColumn[];
  rows: Record<string, string>[];
  message: string;
};

export type ViewObject = { name: string };

// A non-table database object browsed in the database-card object tabs (F14): schema (Postgres
// only), name, and read-only DDL/source. Fetched lazily per (dbId, kind), NOT persisted on the node.
export type ObjectKind = "procedure" | "function" | "trigger" | "sequence";

export type DatabaseObject = {
  schema: string | null;
  name: string;
  definition: string;
};

// The read-only Structure view (F6 #14). SQL engines populate all four sections; MongoDB fills
// `indexes` only (documents have no columns / FKs / SQL constraints).
export type StructureColumn = {
  name: string;
  dataType: string;
  nullable: boolean;
  isPrimaryKey: boolean;
  defaultValue: string | null;
  ordinal: number;
};

export type IndexInfo = {
  name: string;
  columns: string[];
  isUnique: boolean;
  isPrimary: boolean;
};

export type ForeignKey = {
  name: string;
  columns: string[];
  referencedTable: string;
  // The referenced table's schema (Postgres); null for MySQL/SQLite. Used to resolve the target
  // table node id when navigating a foreign key.
  referencedSchema: string | null;
  referencedColumns: string[];
};

export type ConstraintInfo = {
  name: string;
  kind: "check" | "unique";
  definition: string | null;
};

export type TableStructure = {
  columns: StructureColumn[];
  indexes: IndexInfo[];
  foreignKeys: ForeignKey[];
  constraints: ConstraintInfo[];
};

// The catalog returned on connect (F6 #15): browsable tables PLUS the database's views.
export type ConnectCatalog = {
  tables: TableRef[];
  views: TableRef[];
};

export type SavedScript = { name: string; sql: string };

export type SavedJsScript = { name: string; code: string };

// A query variable: a name and its verbatim substitution value. Per-database, flat (no scopes).
// Referenced in the SQL/Query editor as `{{name}}` and substituted on Run.
export type Variable = { name: string; value: string };

export type TableNode = {
  kind: "table";
  id: string;
  name: string;
  // The owning Postgres schema, carried so every table command can address the table as
  // (schema, table); null for MySQL/SQLite (no schema level). The sidebar groups by this.
  schema: string | null;
  columns: ResultColumn[];
  rows: Record<string, string>[];
};

type DatabaseNodeBase = {
  kind: "database";
  id: string;
  name: string;
  // Optional per-database accent color (lowercase `#rrggbb` hex) used as a border/orientation cue
  // across the sidebar row, tabs, and content frame. null = no accent (default border).
  accentColor: string | null;
  // When true, every write path to this database is blocked at the frontend boundary (table
  // mutations + write-shaped SQL) - a prod safety cue paired with accentColor. Default false.
  readOnly: boolean;
  // When true, this database runs in manual-commit mode (auto-commit OFF): the first write opens a
  // transaction on a pinned connection, reads see the uncommitted changes, and a Commit/Rollback
  // control finishes it. SQL engines only (MongoDB has no manual-commit). Default false.
  manualCommit: boolean;
  // Optional default schema (Postgres). When set, the sidebar shows ONLY this schema's tables
  // (strict - a stale value shows none) and renders them with the bare name (never `schema.table`).
  // Tree DISPLAY only; the SQL editor/autocomplete are unaffected. null = all schemas. Default null.
  defaultSchema: string | null;
  tables: TableNode[];
  views: ViewObject[];
  sql: string;
  savedScripts: SavedScript[];
  savedJsScripts: SavedJsScript[];
  // Per-database query variables, referenced as `{{name}}` in the editor and substituted on Run.
  // Default []. Persisted in workspace.json (mirrors savedScripts).
  variables: Variable[];
  result: QueryResult;
};

export type NetworkDatabaseNode = DatabaseNodeBase & NetworkConnection;

export type SqliteDatabaseNode = DatabaseNodeBase & SqliteConnection;

export type MongoDatabaseNode = DatabaseNodeBase & MongoConnection;

export type DynamoDatabaseNode = DatabaseNodeBase & DynamoConnection;

export type DatabaseNode =
  | NetworkDatabaseNode
  | SqliteDatabaseNode
  | MongoDatabaseNode
  | DynamoDatabaseNode;

export function connectionOf(node: DatabaseNode): ConnectionConfig {
  if (node.engine === "sqlite") {
    return { engine: "sqlite", file: node.file };
  }
  if (node.engine === "mongodb") {
    return {
      engine: "mongodb",
      host: node.host,
      port: node.port,
      database: node.database,
      user: node.user,
      password: node.password,
      ...(node.uri ? { uri: node.uri } : {}),
    };
  }
  if (node.engine === "dynamodb") {
    return {
      engine: "dynamodb",
      region: node.region,
      accessKeyId: node.accessKeyId,
      secretAccessKey: node.secretAccessKey,
      ...(node.sessionToken ? { sessionToken: node.sessionToken } : {}),
      ...(node.endpoint ? { endpoint: node.endpoint } : {}),
    };
  }
  return {
    engine: node.engine,
    host: node.host,
    port: node.port,
    database: node.database,
    user: node.user,
    password: node.password,
  };
}

export type FolderNode = {
  kind: "folder";
  id: string;
  name: string;
  children: TreeNode[];
  dotenv?: string;
  strayDotenv?: string;
};

export type TreeNode = FolderNode | DatabaseNode | TableNode;

export function folderIds(nodes: readonly TreeNode[]): string[] {
  return nodes.flatMap((node) =>
    node.kind === "folder" ? [node.id, ...folderIds(node.children)] : [],
  );
}

// A synthetic tab id: the app Settings view lives in the pane tab lists like a node tab.
export const SETTINGS_TAB_ID = "__settings__";
