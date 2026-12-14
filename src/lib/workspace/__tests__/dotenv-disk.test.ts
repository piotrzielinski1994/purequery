import { planReconcile } from "@pziel/pureui";
import { describe, expect, it } from "vitest";
import {
  deserialize,
  type FileMap,
  MANIFEST,
  serialize,
  WORKSPACE_FILE_RULES,
} from "@/lib/workspace/disk-format";
import { effectiveEnv } from "@/lib/workspace/dotenv";
import { createInMemoryWorkspaceFs } from "@/lib/workspace/in-memory-fs";
import type { TreeNode } from "@/lib/workspace/model";

const MANIFEST_TEXT = JSON.stringify({ schemaVersion: 1, name: "W" });

function db(id: string, name: string, fields: Record<string, unknown> = {}) {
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
    ...fields,
  });
}

function folder(id: string, name: string) {
  return JSON.stringify({ id, name, order: 0 });
}

function load(files: FileMap): TreeNode[] {
  const result = deserialize(files);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.tree;
}

function names(nodes: TreeNode[]): string[] {
  return nodes.flatMap((node) =>
    node.kind === "folder" ? [node.name, ...names(node.children)] : [node.name],
  );
}

function values(env: ReturnType<typeof effectiveEnv>): Record<string, string> {
  return Object.fromEntries(
    [...env.entries()].map(([key, entry]) => [key, entry.value]),
  );
}

describe(".env load (AC-001)", () => {
  // AC-001, TC-002 (edge) - behavior
  it("should load the root and each folder .env next to a folder.json and ignore a .env in a directory without folder.json", () => {
    const files: FileMap = {
      [MANIFEST]: MANIFEST_TEXT,
      ".env": "R=r",
      "f/folder.json": folder("folder-f", "f"),
      "f/.env": "F=f",
      "f/g/folder.json": folder("folder-g", "g"),
      "f/g/.env": "G=g",
      "f/g/deep.db.json": db("db-deep", "deep"),
      "stray/.env": "S=s",
      "loose/.env": "L=l",
      "loose/x.db.json": db("db-loose", "loose_db"),
    };

    const tree = load(files);

    expect(values(effectiveEnv(tree, files[".env"], "db-deep"))).toEqual({
      R: "r",
      F: "f",
      G: "g",
    });
    expect(values(effectiveEnv(tree, files[".env"], "db-loose"))).toEqual({
      R: "r",
    });
    expect(names(tree)).not.toContain("stray");
  });
});

describe(".db.json port with a token (AC-006)", () => {
  // AC-006, TC-013 (persistence) - behavior
  it("should load a .db.json with a string token port and serialize it back to the same text with numeric ports kept as numbers", () => {
    const seeded = serialize(
      load({
        [MANIFEST]: MANIFEST_TEXT,
        "tok.db.json": db("db-tok", "tok", {
          host: "{{process.env.H}}",
          password: "{{process.env.P}}",
        }),
        "num.db.json": db("db-num", "num"),
      }),
      "W",
    );
    const tokenText = seeded["tok.db.json"].replace(
      /"port":(\s*)5432/,
      '"port":$1"{{process.env.PORT}}"',
    );
    const files: FileMap = { ...seeded, "tok.db.json": tokenText };

    const again = serialize(load(files), "W");

    expect(again["tok.db.json"]).toBe(tokenText);
    expect(JSON.parse(again["tok.db.json"])).toMatchObject({
      host: "{{process.env.H}}",
      port: "{{process.env.PORT}}",
      password: "{{process.env.P}}",
    });
    expect(JSON.parse(again["num.db.json"]).port).toBe(5432);
  });
});

describe("folder .env follows its folder (AC-012)", () => {
  const current: FileMap = {
    [MANIFEST]: MANIFEST_TEXT,
    ".env": "R=r",
    "stray/.env": "S=s",
    "f/folder.json": folder("folder-f", "f"),
    "f/.env": "K=v",
    "f/a.db.json": db("db-a", "a"),
    "g/folder.json": folder("folder-g", "g"),
  };

  function rename(nodes: TreeNode[], id: string, name: string): TreeNode[] {
    return nodes.map((node) =>
      node.id === id
        ? { ...node, name }
        : node.kind === "folder"
          ? { ...node, children: rename(node.children, id, name) }
          : node,
    );
  }

  function expectUnmanagedKept(plan: ReturnType<typeof planReconcile>) {
    expect(plan.remove).not.toContain(".env");
    expect(plan.remove).not.toContain("stray/.env");
    expect(plan.write).not.toHaveProperty(".env");
    expect(plan.write).not.toHaveProperty("stray/.env");
  }

  // AC-012, TC-026 (lifecycle: rename) - behavior
  it("should write the .env in the renamed folder directory and remove the old one if a folder is renamed", () => {
    const next = serialize(rename(load(current), "folder-f", "h"), "W");

    const plan = planReconcile(current, next, WORKSPACE_FILE_RULES);

    expect(next["h/.env"]).toBe("K=v");
    expect(plan.remove).toContain("f/.env");
    expectUnmanagedKept(plan);
  });

  // AC-012, TC-026 (lifecycle: move) - behavior
  it("should write the .env under the new parent and remove the old one if a folder is moved into another folder", () => {
    const tree = load(current);
    const moved = tree.find((node) => node.id === "folder-f");
    const next = serialize(
      tree
        .filter((node) => node.id !== "folder-f")
        .map((node) =>
          node.id === "folder-g" && node.kind === "folder" && moved
            ? { ...node, children: [...node.children, moved] }
            : node,
        ),
      "W",
    );

    const plan = planReconcile(current, next, WORKSPACE_FILE_RULES);

    expect(next["g/f/.env"]).toBe("K=v");
    expect(plan.remove).toContain("f/.env");
    expectUnmanagedKept(plan);
  });

  // AC-012, TC-026 (lifecycle: delete) - behavior
  it("should remove the folder .env and keep the root and stray .env if the folder is deleted", () => {
    const next = serialize(
      load(current).filter((node) => node.id !== "folder-f"),
      "W",
    );

    const plan = planReconcile(current, next, WORKSPACE_FILE_RULES);

    expect(plan.remove).toContain("f/.env");
    expectUnmanagedKept(plan);
  });
});

describe("stray .env beside databases (AC-012)", () => {
  // AC-001, AC-012 (edge) - behavior (persisted data)
  it("should keep a .env in a directory without folder.json unchanged and unloaded through two tree writes", async () => {
    const workspaces: Record<string, FileMap> = {
      "/ws": {
        [MANIFEST]: MANIFEST_TEXT,
        ".env": "R=r",
        "loose/.env": "# keep\nL=l",
        "loose/x.db.json": db("db-loose", "loose_db"),
      },
    };
    const fs = createInMemoryWorkspaceFs(workspaces);
    const read = await fs.readWorkspace("/ws");
    if (!read.ok) {
      throw new Error(read.error);
    }
    const tree = load(read.files);

    await fs.writeWorkspace("/ws", serialize(tree, "W"));
    await fs.writeWorkspace("/ws", serialize(tree, "W"));

    expect(workspaces["/ws"]["loose/.env"]).toBe("# keep\nL=l");
    expect(workspaces["/ws"]).toHaveProperty("loose/folder.json");
    expect(values(effectiveEnv(tree, "R=r", "db-loose"))).toEqual({ R: "r" });
  });
});
