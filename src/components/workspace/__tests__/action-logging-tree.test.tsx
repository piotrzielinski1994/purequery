import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fixtureTree,
  scratchDb,
} from "@/components/workspace/__tests__/fixtures";
import {
  useWorkspace,
  WorkspaceProvider,
} from "@/components/workspace/workspace-context";
import { parseLogLine } from "@/lib/workspace/log-line";
import type { TreeNode } from "@/lib/workspace/model";
import {
  clearLogLines,
  expectAreaPrefixed,
  linesMatching,
  logLines,
} from "@/test/log-capture";

vi.mock("@/lib/logging/log", async () =>
  (await import("@/test/log-capture")).createLogModuleMock(),
);

vi.mock("@/lib/tauri", () => ({
  connectDatabase: vi.fn(),
  fetchSchema: vi.fn(() => Promise.resolve([])),
  cancelConnect: vi.fn(),
  disconnectDatabase: vi.fn(),
}));

vi.mock("sonner", () => ({
  Toaster: () => null,
  toast: { success: vi.fn(), error: vi.fn() },
}));

const MY_DB_ID = "6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f";

const treeWithMyDb: TreeNode[] = [
  ...fixtureTree,
  { ...scratchDb, id: MY_DB_ID, name: "My DB" },
];

// Drives the provider's tree actions directly - the shared action functions every trigger
// (context menu, shortcut, drag) ends in.
function TreeProbe() {
  const { createFolder, renameNode, moveNode, removeNodes } = useWorkspace();
  return (
    <div>
      <button type="button" onClick={() => createFolder()}>
        create folder
      </button>
      <button
        type="button"
        onClick={() => renameNode("folder-staging", "staging eu")}
      >
        rename staging
      </button>
      <button
        type="button"
        onClick={() => renameNode(MY_DB_ID, "Prod Primary")}
      >
        rename my db
      </button>
      <button type="button" onClick={() => renameNode(MY_DB_ID, "   ")}>
        blank rename my db
      </button>
      <button
        type="button"
        onClick={() => moveNode("db-scratch", { parentId: null, index: 0 })}
      >
        move scratch
      </button>
      <button
        type="button"
        onClick={() =>
          removeNodes(["folder-prod", "folder-staging", "db-scratch"])
        }
      >
        delete three
      </button>
    </div>
  );
}

function renderProbe() {
  render(
    <WorkspaceProvider tree={treeWithMyDb} onTreeChange={vi.fn()}>
      <TreeProbe />
    </WorkspaceProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  clearLogLines();
});

afterEach(() => {
  expectAreaPrefixed();
});

describe("tree action logging", () => {
  // AC-015, TC-017 - behavior: create folder, rename, move and a 3-node multi-delete each write one
  // info line; the delete line carries count=3.
  it("should write one info line per tree action and count=3 on the multi-delete if four tree actions run", async () => {
    const user = userEvent.setup();
    renderProbe();

    await user.click(screen.getByRole("button", { name: "create folder" }));
    await user.click(screen.getByRole("button", { name: "rename staging" }));
    await user.click(screen.getByRole("button", { name: "move scratch" }));
    await user.click(screen.getByRole("button", { name: "delete three" }));

    expect(
      linesMatching(/^tree: create folder folder_id=\S+/, "info"),
    ).toHaveLength(1);
    expect(
      linesMatching(/^tree: rename \w+_id=folder-staging\b/, "info"),
    ).toHaveLength(1);
    expect(
      linesMatching(/^tree: move node_id=db-scratch\b/, "info"),
    ).toHaveLength(1);
    expect(linesMatching(/^tree: delete count=3\b/, "info")).toHaveLength(1);
    expect(linesMatching(/^tree: /, "info")).toHaveLength(4);
  });

  // AC-011, AC-012, TC-012 - behavior: a database labelled with spaces is identified by its id key,
  // never by its label, and the Logs-tab parser reads back the full id.
  it("should identify a renamed database by its id and never by its label if a labelled database is renamed", async () => {
    const user = userEvent.setup();
    renderProbe();

    await user.click(screen.getByRole("button", { name: "rename my db" }));

    const [line] = linesMatching(/^tree: rename /, "info");
    expect(line).toBeDefined();
    expect(line.message).not.toContain("My DB");
    expect(line.message).not.toContain("Prod Primary");
    const parsed = parseLogLine(`[2026-11-30T12:00:00Z][INFO] ${line.message}`);
    const idKey = Object.keys(parsed.kv).find((key) =>
      ["database_id", "node_id"].includes(key),
    );
    expect(idKey).toBeDefined();
    expect(parsed.kv[idKey as string]).toBe(MY_DB_ID);
  });

  // AC-015 (edge: a blank rename is ignored) - behavior: the ignored blank rename writes no line;
  // only the real rename does.
  it("should write no rename line for a blank name and one for a real rename", async () => {
    const user = userEvent.setup();
    renderProbe();

    await user.click(
      screen.getByRole("button", { name: "blank rename my db" }),
    );
    expect(linesMatching(/^tree: rename /)).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "rename my db" }));
    expect(linesMatching(/^tree: rename /)).toHaveLength(1);
    expect(logLines().some((line) => line.message.includes("   "))).toBe(false);
  });
});
