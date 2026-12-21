import { beforeEach, describe, expect, it, vi } from "vitest";

// Fake the two Rust commands tauri-fs.ts calls (workspace_read / workspace_apply) over an in-memory
// disk, so the adapter's reconcile + write queue run without a webview.

const disk = new Map<string, string>();
const calls: string[] = [];

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn((command: string, args: Record<string, unknown>) => {
    calls.push(command);
    const root = args.root as string;
    if (command === "workspace_read") {
      if (root === FORBIDDEN_ROOT) {
        return Promise.reject("Access is denied. (os error 5)");
      }
      const files: Record<string, string> = {};
      for (const [path, content] of disk) {
        if (path.startsWith(`${root}/`)) {
          files[path.slice(root.length + 1)] = content;
        }
      }
      return Promise.resolve(files);
    }
    if (command === "workspace_apply") {
      if (root === FORBIDDEN_ROOT) {
        return Promise.reject("Access is denied. (os error 5)");
      }
      const write = args.write as Record<string, string>;
      for (const [rel, content] of Object.entries(write)) {
        disk.set(`${root}/${rel}`, content);
      }
      for (const rel of args.remove as string[]) {
        disk.delete(`${root}/${rel}`);
      }
      return Promise.resolve();
    }
    return Promise.reject(`unknown command ${command}`);
  }),
}));

import { createTauriWorkspaceFs } from "@/lib/workspace/tauri-fs";

const ROOT = "\\\\wsl.localhost/Ubuntu/home/user/config/dist/purequery";
const FORBIDDEN_ROOT = "C:/locked";

beforeEach(() => {
  disk.clear();
  calls.length = 0;
});

describe("createTauriWorkspaceFs writeWorkspace", () => {
  // behavior: the workspace is written through the app's own Rust commands, never plugin-fs scope
  it("should write a fresh root through the workspace_apply command", async () => {
    const fs = createTauriWorkspaceFs();

    const result = await fs.writeWorkspace(ROOT, {
      "purequery.workspace.json": "{}",
      "dir1/folder.json": "{}",
    });

    expect(result.ok).toBe(true);
    expect(calls).toContain("workspace_apply");
    expect(disk.get(`${ROOT}/purequery.workspace.json`)).toBe("{}");
    expect(disk.get(`${ROOT}/dir1/folder.json`)).toBe("{}");
  });

  // behavior: a second write removes the managed file the new tree dropped
  it("should remove a managed file that the next write no longer contains", async () => {
    const fs = createTauriWorkspaceFs();

    await fs.writeWorkspace(ROOT, {
      "purequery.workspace.json": "{}",
      "gone.db.json": '{"id":"g"}',
      "stay.db.json": '{"id":"s"}',
    });
    await fs.writeWorkspace(ROOT, {
      "purequery.workspace.json": "{}",
      "stay.db.json": '{"id":"s"}',
    });

    expect(disk.has(`${ROOT}/gone.db.json`)).toBe(false);
    expect(disk.get(`${ROOT}/stay.db.json`)).toBe('{"id":"s"}');
  });

  // behavior: an OS write error surfaces as a failed WriteResult, never a throw
  it("should return the OS error when the write fails", async () => {
    const fs = createTauriWorkspaceFs();

    const result = await fs.writeWorkspace(FORBIDDEN_ROOT, {
      "purequery.workspace.json": "{}",
    });

    expect(result).toEqual({
      ok: false,
      error: "Failed to write workspace: Access is denied. (os error 5)",
    });
  });
});

describe("createTauriWorkspaceFs overlapping writes", () => {
  it("should leave only the last tree's files if writes overlap (rename typed per keystroke)", async () => {
    const fs = createTauriWorkspaceFs();
    const tree = (slug: string) => ({
      "purequery.workspace.json": "{}",
      [`${slug}.db.json`]: '{"id":"same"}',
    });

    const results = await Promise.all([
      fs.writeWorkspace(ROOT, tree("q")),
      fs.writeWorkspace(ROOT, tree("qw")),
      fs.writeWorkspace(ROOT, tree("qwe")),
    ]);

    expect(results.every((result) => result.ok)).toBe(true);
    const dbFiles = [...disk.keys()].filter((path) =>
      path.endsWith(".db.json"),
    );
    expect(dbFiles).toEqual([`${ROOT}/qwe.db.json`]);
  });
});

describe("createTauriWorkspaceFs readWorkspace", () => {
  // behavior: read returns the files the workspace_read command collected
  it("should return the files read by the workspace_read command", async () => {
    disk.set(`${ROOT}/purequery.workspace.json`, '{"schemaVersion":1}');
    disk.set(`${ROOT}/dir1/folder.json`, '{"id":"f"}');

    const read = await createTauriWorkspaceFs().readWorkspace(ROOT);

    expect(read).toEqual({
      ok: true,
      files: {
        "purequery.workspace.json": '{"schemaVersion":1}',
        "dir1/folder.json": '{"id":"f"}',
      },
    });
  });

  // behavior: an OS read error surfaces as a failed ReadResult
  it("should return the OS error when the read fails", async () => {
    const read = await createTauriWorkspaceFs().readWorkspace(FORBIDDEN_ROOT);

    expect(read).toEqual({
      ok: false,
      error: "Failed to read workspace: Access is denied. (os error 5)",
    });
  });
});

describe("createTauriWorkspaceFs writeEnv", () => {
  // behavior: the root .env goes through the same command, without touching other files
  it("should write the root .env through workspace_apply", async () => {
    disk.set(`${ROOT}/a.db.json`, "{}");

    const result = await createTauriWorkspaceFs().writeEnv(ROOT, "KEY=1\n");

    expect(result.ok).toBe(true);
    expect(disk.get(`${ROOT}/.env`)).toBe("KEY=1\n");
    expect(disk.get(`${ROOT}/a.db.json`)).toBe("{}");
  });
});
