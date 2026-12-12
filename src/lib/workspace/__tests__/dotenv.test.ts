import { describe, expect, it } from "vitest";
import {
  deserialize,
  type FileMap,
  MANIFEST,
} from "@/lib/workspace/disk-format";
import { effectiveEnv, parseDotenv } from "@/lib/workspace/dotenv";
import type { TreeNode } from "@/lib/workspace/model";

function db(id: string, name: string): string {
  return JSON.stringify({
    id,
    name,
    order: 0,
    engine: "postgres",
    host: "h",
    port: 5432,
    database: "d",
    user: "u",
    password: "p",
  });
}

function treeOf(files: FileMap): TreeNode[] {
  const result = deserialize({
    [MANIFEST]: JSON.stringify({ schemaVersion: 1, name: "W" }),
    ...files,
  });
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.tree;
}

function values(env: ReturnType<typeof effectiveEnv>): Record<string, string> {
  return Object.fromEntries(
    [...env.entries()].map(([key, entry]) => [key, entry.value]),
  );
}

describe("parseDotenv (AC-001)", () => {
  // AC-001, TC-001 - behavior
  it("should keep KEY=value pairs by the dotenv rules if the text holds comments, blanks, quotes, a bare line and a repeated key", () => {
    const text = "# c\n\nA=1\nB = two \nC=\"q v\"\nD='x'\nE=a=b#c\nnoeq\nA=3";

    expect(Object.fromEntries(parseDotenv(text))).toEqual({
      A: "3",
      B: "two",
      C: "q v",
      D: "x",
      E: "a=b#c",
    });
  });
});

describe("effectiveEnv (AC-002)", () => {
  // AC-002, TC-003 - behavior
  it("should overlay ancestor folder .env files on the root .env with the nearest folder winning if the database sits in nested folders", () => {
    const tree = treeOf({
      "f/folder.json": JSON.stringify({ id: "folder-f", name: "f", order: 0 }),
      "f/.env": "K=f",
      "f/g/folder.json": JSON.stringify({
        id: "folder-g",
        name: "g",
        order: 0,
      }),
      "f/g/.env": "K=g\nG=g",
      "f/g/deep.db.json": db("db-deep", "deep"),
      "f/mid.db.json": db("db-mid", "mid"),
      "top.db.json": db("db-top", "top"),
    });
    const root = "K=r\nR=r";

    expect(values(effectiveEnv(tree, root, "db-deep"))).toEqual({
      K: "g",
      R: "r",
      G: "g",
    });
    expect(values(effectiveEnv(tree, root, "db-mid"))).toEqual({
      K: "f",
      R: "r",
    });
    expect(values(effectiveEnv(tree, root, "db-top"))).toEqual({
      K: "r",
      R: "r",
    });
  });
});
