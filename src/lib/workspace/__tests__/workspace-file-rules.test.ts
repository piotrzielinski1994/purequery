import { planReconcile } from "@pziel/pureui";
import { describe, expect, it } from "vitest";
import {
  deserialize,
  type FileMap,
  MANIFEST,
  serialize,
  WORKSPACE_FILE_RULES,
} from "@/lib/workspace/disk-format";
import { createInMemoryWorkspaceFs } from "@/lib/workspace/in-memory-fs";
import type { TreeNode } from "@/lib/workspace/model";

const MANIFEST_TEXT = JSON.stringify({ schemaVersion: 1, name: "W" });

function folder(id: string, name: string) {
  return JSON.stringify({ id, name, order: 0 });
}

function db(id: string, name: string) {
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

function load(files: FileMap): TreeNode[] {
  const result = deserialize(files);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.tree;
}

function clearFolderDotenv(nodes: TreeNode[], id: string): TreeNode[] {
  return nodes.map((node) =>
    node.kind !== "folder"
      ? node
      : node.id === id
        ? { ...node, dotenv: "" }
        : { ...node, children: clearFolderDotenv(node.children, id) },
  );
}

describe("purequery workspace file rules on the shared reconcile (R1)", () => {
  // AC-015, AC-016 - behavior: purequery's rules keep the tree-owned .env lifecycle on pureui planReconcile
  it("should remove an orphaned database file and a cleared folder .env and keep unmanaged files if purequery's rules drive the shared reconcile", () => {
    const current: FileMap = {
      [MANIFEST]: MANIFEST_TEXT,
      ".env": "R=r",
      "notes.txt": "n",
      "stray/.env": "S=s",
      "f/folder.json": folder("folder-f", "f"),
      "f/.env": "K=v",
      "gone.db.json": db("db-gone", "gone"),
    };
    const next: FileMap = {
      [MANIFEST]: MANIFEST_TEXT,
      "f/folder.json": folder("folder-f", "f"),
    };

    const plan = planReconcile(current, next, WORKSPACE_FILE_RULES);

    expect([...plan.remove].sort()).toEqual(["f/.env", "gone.db.json"]);
  });

  // AC-016, TC-026 - behavior (pin): clearing a folder dotenv removes its .env on disk, a stray .env stays
  it("should remove the folder .env and keep a stray .env if the folder dotenv is cleared and the workspace reloaded", async () => {
    const workspaces: Record<string, FileMap> = {
      "/ws": {
        [MANIFEST]: MANIFEST_TEXT,
        "stray/.env": "S=s",
        "stray/x.db.json": db("db-x", "x"),
        "f/folder.json": folder("folder-f", "f"),
        "f/.env": "K=v",
      },
    };
    const fs = createInMemoryWorkspaceFs(workspaces);
    const read = await fs.readWorkspace("/ws");
    if (!read.ok) {
      throw new Error(read.error);
    }

    await fs.writeWorkspace(
      "/ws",
      serialize(clearFolderDotenv(load(read.files), "folder-f"), "W"),
    );
    const reloaded = await fs.readWorkspace("/ws");

    if (!reloaded.ok) {
      throw new Error(reloaded.error);
    }
    expect(reloaded.files).not.toHaveProperty("f/.env");
    expect(reloaded.files["stray/.env"]).toBe("S=s");
  });
});
