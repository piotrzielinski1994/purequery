import { moveNode } from "@pziel/pureui";
import { describe, expect, it } from "vitest";
import type {
  DatabaseNode,
  FolderNode,
  TableNode,
  TreeNode,
} from "@/lib/workspace/model";

const database = (id: string, name = id): DatabaseNode => ({
  kind: "database",
  id,
  name,
  engine: "postgres",
  host: "localhost",
  port: 5432,
  database: name,
  user: "u",
  password: "",
  tables: [],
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
  accentColor: null,
  readOnly: false,
  manualCommit: false,
  defaultSchema: null,
});

const table = (id: string, name = id): TableNode => ({
  kind: "table",
  id,
  name,
  schema: null,
  columns: [],
  rows: [],
});

const folder = (id: string, children: TreeNode[], name = id): FolderNode => ({
  kind: "folder",
  id,
  name,
  children,
});

describe("moveNode on purequery node kinds", () => {
  // AC-006, E-3, TC-006 - behavior: a database is NOT a container; dropping into one is rejected.
  it("should return the original tree unchanged if the target parentId points at a database", () => {
    const tree: TreeNode[] = [database("scratch_db"), folder("staging", [])];

    const result = moveNode(tree, "staging", {
      parentId: "scratch_db",
      index: 0,
    });

    expect(result).toEqual(tree);
  });

  // AC-006 - behavior: reparenting a database into another database is rejected.
  it("should return the original tree unchanged if a database is dropped into a database", () => {
    const tree: TreeNode[] = [database("a"), database("b")];

    const result = moveNode(tree, "a", { parentId: "b", index: 0 });

    expect(result).toEqual(tree);
  });

  // AC-007 - behavior: a table is never a container; dropping into one is rejected.
  it("should return the original tree unchanged if the target parentId points at a table", () => {
    const tree: TreeNode[] = [
      database("db1"),
      folder("staging", [table("tbl1")]),
    ];

    const result = moveNode(tree, "db1", { parentId: "tbl1", index: 0 });

    expect(result).toEqual(tree);
  });
});
