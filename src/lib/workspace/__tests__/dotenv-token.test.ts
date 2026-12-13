import { describe, expect, it } from "vitest";
import {
  deserialize,
  type FileMap,
  MANIFEST,
} from "@/lib/workspace/disk-format";
import { effectiveEnv, setDotenvValue } from "@/lib/workspace/dotenv";

function treeOf(files: FileMap) {
  const loaded = deserialize({
    [MANIFEST]: JSON.stringify({ schemaVersion: 1, name: "W" }),
    ...files,
  });
  if (!loaded.ok) {
    throw new Error(loaded.error);
  }
  return loaded.tree;
}

describe("setDotenvValue", () => {
  it("should replace the matching key line and keep comments and other lines", () => {
    expect(setDotenvValue("# c\nA=1\nB=2", "A", "9")).toBe("# c\nA=9\nB=2");
  });

  it("should append a key the text does not define", () => {
    expect(setDotenvValue("A=1", "B", "2")).toBe("A=1\nB=2");
    expect(setDotenvValue("", "B", "2")).toBe("B=2");
  });

  it("should quote a value with edge whitespace so it reads back unchanged", () => {
    expect(setDotenvValue("A=1", "A", " x ")).toBe('A=" x "');
  });
});

describe("effectiveEnv provenance", () => {
  const tree = treeOf({
    "analytics/folder.json": JSON.stringify({
      id: "folder-analytics",
      name: "analytics",
      order: 0,
    }),
    "analytics/.env": "K=v1",
    "analytics/reports.db.json": JSON.stringify({
      id: "db-reports",
      name: "reports",
      order: 0,
      engine: "postgres",
      host: "h",
      port: 5432,
      database: "d",
      user: "u",
      password: "p",
    }),
  });

  it("should tag each key with the folder that provides it, null for the root .env", () => {
    const env = effectiveEnv(tree, "R=r", "db-reports");

    expect(env.get("K")?.folderId).toBe("folder-analytics");
    expect(env.get("R")?.folderId).toBeNull();
  });

  it("should include a folder's own .env when the scope is that folder", () => {
    const env = effectiveEnv(tree, "R=r", "folder-analytics");

    expect(env.get("K")).toEqual({
      value: "v1",
      source: "analytics/.env",
      folderId: "folder-analytics",
    });
  });
});
